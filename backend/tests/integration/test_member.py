"""Intent: a signed-in member's ratings, seen, watchlist, likes, reviews and lists persist
and each change appends the matching event to user_painting_interactions (the task's
done-when: Seen, 4.5 stars, a new list and a review all survive and leave events)."""
import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from backend.config.schema import ensure_schema
from backend.models.models import InteractionType, UserPaintingInteraction

P = "Q152867"


def events(engine, painting_id=P):
    with Session(engine) as s:
        rows = s.scalars(
            select(UserPaintingInteraction)
            .where(UserPaintingInteraction.painting_id == painting_id)
            .order_by(UserPaintingInteraction.id)
        )
        return [(e.event_type, e.rating, e.list_id) for e in rows]


def put(client, **body):
    return client.put(f"/api/me/paintings/{P}", json=body)


def test_state_starts_empty(client):
    assert client.get(f"/api/me/paintings/{P}").json() == {
        "rating": None, "seen": False, "seen_how": None, "seen_on": None, "watchlist": False, "liked": False,
    }


def test_seen_rating_like_survive_and_leave_events(client, engine):
    r = put(client, seen=True, seen_how="in-person", seen_on="2024-05-01", rating=4.5, liked=True)
    assert r.status_code == 200
    state = client.get(f"/api/me/paintings/{P}").json()
    assert state == {
        "rating": 4.5, "seen": True, "seen_how": "in-person", "seen_on": "2024-05-01",
        "watchlist": False, "liked": True,
    }
    assert events(engine) == [
        (InteractionType.RATE, 4.5, None),
        (InteractionType.LIKE, None, None),
        (InteractionType.SEEN, None, None),
    ]


PRADO = "Q160112"


def test_museum_seen_counts_only_in_person_paintings_of_that_museum(client):
    """The museum page's 'You've seen N of M here in person' (museum-pages task)."""
    assert client.get(f"/api/me/museums/{PRADO}/seen").json() == {"seen_in_person": 0, "total": 3}
    client.put("/api/me/paintings/Q152867", json={"seen": True, "seen_how": "in-person"})  # Prado
    client.put("/api/me/paintings/Q1173", json={"seen": True, "seen_how": "online"})  # Prado, online
    client.put("/api/me/paintings/Q1091086", json={"watchlist": True})  # Prado, not seen
    client.put("/api/me/paintings/Q2736334", json={"seen": True, "seen_how": "in-person"})  # Galdiano
    assert client.get(f"/api/me/museums/{PRADO}/seen").json() == {"seen_in_person": 1, "total": 3}
    assert client.get("/api/me/museums/Q386570/seen").json() == {"seen_in_person": 1, "total": 1}


def test_museum_seen_needs_sign_in_and_a_known_museum(client, anon_client):
    assert client.get("/api/me/museums/Q0/seen").status_code == 404
    client.cookies.clear()
    assert anon_client.get(f"/api/me/museums/{PRADO}/seen").status_code == 401


def test_unchanged_values_append_no_event(client, engine):
    put(client, rating=3, watchlist=True)
    put(client, rating=3, watchlist=True)
    assert events(engine) == [(InteractionType.RATE, 3.0, None), (InteractionType.WATCHLIST, None, None)]


def test_clearing_and_undoing_are_events_too(client, engine):
    put(client, rating=2, liked=True, seen=True)
    put(client, rating=None, liked=False, seen=False)
    assert client.get(f"/api/me/paintings/{P}").json()["rating"] is None
    assert [e[0] for e in events(engine)][3:] == [
        InteractionType.RATE, InteractionType.UNLIKE, InteractionType.UNSEEN,
    ]
    assert events(engine)[3][1] is None


def test_seeing_takes_it_off_the_watchlist(client, engine):
    put(client, watchlist=True)
    state = put(client, seen=True).json()
    assert state["watchlist"] is False and state["seen"] is True
    assert [e[0] for e in events(engine)] == [
        InteractionType.WATCHLIST, InteractionType.SEEN, InteractionType.UNWATCHLIST,
    ]


@pytest.mark.parametrize("body", [
    {"rating": 4.3}, {"rating": 0}, {"rating": 5.5}, {"seen_how": "dreamt"}, {"seen": None}, {"mood": 1},
])
def test_invalid_state_is_rejected_and_nothing_is_recorded(client, engine, body):
    assert put(client, **body).status_code == 422
    assert events(engine) == []


def test_seen_details_need_seen(client):
    assert put(client, seen_how="online").status_code == 409


def test_unknown_painting_is_404_on_every_painting_route(client):
    for method, path, body in [
        ("get", "/api/me/paintings/Q0", None), ("put", "/api/me/paintings/Q0", {"seen": True}),
        ("get", "/api/paintings/Q0/reviews", None), ("post", "/api/paintings/Q0/reviews", {"text": "x"}),
        ("get", "/api/paintings/Q0/ratings", None), ("get", "/api/paintings/Q0/lists", None),
    ]:
        assert getattr(client, method)(path, **({"json": body} if body else {})).status_code == 404, path


def test_review_is_listed_marks_seen_and_can_be_deleted(client, engine):
    put(client, rating=4.5)
    posted = client.post(f"/api/paintings/{P}/reviews", json={"text": "  Glows.  "})
    assert posted.status_code == 201
    review = posted.json()
    assert (review["author"], review["text"], review["rating"], review["mine"]) == ("Maya K", "Glows.", 4.5, True)
    assert client.get(f"/api/paintings/{P}/reviews").json()[0]["id"] == review["id"]
    assert client.get(f"/api/me/paintings/{P}").json()["seen"] is True
    assert client.delete(f"/api/reviews/{review['id']}").status_code == 204
    assert client.get(f"/api/paintings/{P}/reviews").json() == []
    assert client.delete(f"/api/reviews/{review['id']}").status_code == 404
    assert [e[0] for e in events(engine)] == [
        InteractionType.RATE, InteractionType.SEEN, InteractionType.REVIEW, InteractionType.UNREVIEW,
    ]


def test_posting_again_replaces_the_review(client):
    client.post(f"/api/paintings/{P}/reviews", json={"text": "first"})
    client.post(f"/api/paintings/{P}/reviews", json={"text": "second"})
    assert [r["text"] for r in client.get(f"/api/paintings/{P}/reviews").json()] == ["second"]
    assert client.post(f"/api/paintings/{P}/reviews", json={"text": "   "}).status_code == 422


def test_someone_elses_review_cannot_be_deleted(client, engine):
    from backend.models.models import Review, User
    import uuid

    with Session(engine) as s, s.begin():
        other = User(user_id=uuid.uuid4(), display_name="maya")
        s.add(other)
        s.flush()
        s.add(Review(user_id=other.user_id, painting_id=P, text="mine, not yours"))
    theirs = client.get(f"/api/paintings/{P}/reviews").json()[0]
    assert theirs["mine"] is False and theirs["author"] == "maya"
    assert client.delete(f"/api/reviews/{theirs['id']}").status_code == 403


def test_ratings_histogram_counts_half_steps(client):
    assert client.get(f"/api/paintings/{P}/ratings").json() == {"histogram": [0] * 10, "seen_count": 0, "list_count": 0}
    put(client, rating=4.5, seen=True)
    assert client.get(f"/api/paintings/{P}/ratings").json() == {
        "histogram": [0, 0, 0, 0, 0, 0, 0, 0, 1, 0], "seen_count": 1, "list_count": 0,
    }


def test_lists_create_add_remove_and_show_on_the_painting(client, engine):
    created = client.post("/api/me/lists", json={"name": " Madrid "})
    assert created.status_code == 201
    lst = created.json()
    assert (lst["name"], lst["owner"], lst["painting_ids"]) == ("Madrid", "Maya K", [])
    assert client.post("/api/me/lists", json={"name": "Madrid"}).status_code == 409

    url = f"/api/me/lists/{lst['id']}/paintings/{P}"
    assert client.put(url).json()["painting_ids"] == [P]
    assert client.put(url).json()["painting_ids"] == [P]  # idempotent: no second event
    assert client.get("/api/me/lists").json()[0]["painting_ids"] == [P]
    assert [x["id"] for x in client.get(f"/api/paintings/{P}/lists").json()] == [lst["id"]]
    assert client.get(f"/api/paintings/{P}/ratings").json()["list_count"] == 1

    assert client.delete(url).json()["painting_ids"] == []
    assert client.delete(url).json()["painting_ids"] == []
    assert client.get(f"/api/paintings/{P}/lists").json() == []
    assert events(engine) == [
        (InteractionType.LIST_ADD, None, lst["id"]), (InteractionType.LIST_REMOVE, None, lst["id"]),
    ]
    assert client.put(f"/api/me/lists/999/paintings/{P}").status_code == 404
    assert client.put(f"/api/me/lists/{lst['id']}/paintings/Q0").status_code == 404


def test_schema_upgrade_adds_member_columns_to_an_older_database(engine):
    with engine.begin() as c:
        c.execute(text("ALTER TABLE user_painting_state DROP COLUMN rating, DROP COLUMN seen, "
                       "DROP COLUMN seen_how, DROP COLUMN seen_on, DROP COLUMN watchlist"))
        c.execute(text("ALTER TABLE user_painting_interactions DROP COLUMN rating, DROP COLUMN list_id"))
    ensure_schema(engine)
    ensure_schema(engine)  # safe to run on every startup
    with engine.connect() as c:
        cols = {r[0] for r in c.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name='user_painting_state'"))}
    assert {"rating", "seen", "seen_how", "seen_on", "watchlist"} <= cols

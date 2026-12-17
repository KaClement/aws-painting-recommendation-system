"""Intent: the approved profile plan (public profile at /members/{handle}; bio, four favourite
paintings, a banner from them and an uploaded picture; seen, liked, rated,
reviews, lists and an activity feed public; watchlist and viewed only for their owner; one
view recorded per painting page open)."""
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.models import InteractionType, User, UserPaintingInteraction, UserPaintingState
from backend.repositories.profile_repository import ProfileRepository, handle_from_name
from conftest import sign_in

MAJA, THIRD_OF_MAY, WITCHES, MENINAS = "Q152867", "Q1091086", "Q2736334", "Q1173"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def mark(client, painting, **body):
    r = client.put(f"/api/me/paintings/{painting}", json=body)
    assert r.status_code == 200, r.text
    return r


def second_member(anon_client):
    """Signs out, then in with GitHub: a second member with the same display name."""
    anon_client.cookies.clear()
    assert sign_in(anon_client, "github").status_code == 307
    return anon_client


def ids(items, key="painting"):
    return [i[key]["painting_id"] for i in items]


# ----------------------------------------------------------------- edit


def test_edit_profile_round_trip(client):
    """Task words: edit, reload, see the values again."""
    assert client.get("/api/me").json()["handle"] == "maya-k"
    mark(client, MENINAS, seen=True)
    mark(client, MAJA, seen=True)
    patch = client.patch("/api/me", json={
        "display_name": "Maya Kovacs", "handle": "maya", "bio": "  Prado on Sundays.  ",
    })
    assert patch.status_code == 200
    assert client.put("/api/me/favourites", json={"painting_ids": [MENINAS, MAJA]}).status_code == 200
    assert client.patch("/api/me", json={"banner_painting_id": MENINAS}).status_code == 200

    profile = client.get("/api/members/maya").json()
    assert (profile["display_name"], profile["handle"], profile["bio"]) == ("Maya Kovacs", "maya", "Prado on Sundays.")
    assert profile["is_owner"] is True
    assert [f["painting_id"] for f in profile["favourites"]] == [MENINAS, MAJA]
    assert profile["banner_painting_id"] == MENINAS
    assert client.get("/api/me").json()["bio"] == "Prado on Sundays."


def test_clearing_the_bio(client):
    client.patch("/api/me", json={"bio": "x"})
    client.patch("/api/me", json={"bio": ""})
    assert client.get("/api/me").json()["bio"] is None


@pytest.mark.parametrize("body", [
    {"bio": "x" * 301}, {"location": "Madrid"}, {"website": "https://a.example"}, {"display_name": "  "}, {"display_name": None}, {"handle": None}, {"unknown": 1},
    {"avatar_url": "https://tracker.example/p.png"},
])
def test_invalid_profile_edits_are_refused(client, body):
    assert client.patch("/api/me", json=body).status_code == 422


def test_bio_stays_plain_text(client):
    bio = "<script>alert(1)</script> & *stars*"
    assert client.patch("/api/me", json={"bio": bio}).json()["bio"] == bio


def test_a_300_character_bio_is_accepted(client):
    assert client.patch("/api/me", json={"bio": "é" * 300}).status_code == 200


def test_profile_edits_need_sign_in(anon_client):
    assert anon_client.patch("/api/me", json={"bio": "x"}).status_code == 401
    assert anon_client.put("/api/me/favourites", json={"painting_ids": []}).status_code == 401
    assert anon_client.post("/api/me/picture", files={"file": ("a.png", PNG)}).status_code == 401


# --------------------------------------------------------------- handles


@pytest.mark.parametrize("name,handle", [
    ("Maya K", "maya-k"), ("Élodie Müller", "elodie-muller"), ("  --Ada__Lovelace-- ", "ada__lovelace"),
    ("A", "amember"), ("李", "member"), (None, "member"), ("x" * 50, "x" * 30),
])
def test_handle_is_made_from_the_display_name(name, handle):
    assert handle_from_name(name) == handle


@pytest.mark.parametrize("handle", ["ab", "x" * 31, "has space", "dot.dot", "é-accent", "a/b", ""])
def test_bad_handles_are_refused(client, handle):
    assert client.patch("/api/me", json={"handle": handle}).status_code == 422


def test_handle_is_saved_lowercase_and_the_url_ignores_case(client):
    assert client.patch("/api/me", json={"handle": "  MaYa_3 "}).json()["handle"] == "maya_3"
    assert client.get("/api/members/MAYA_3").status_code == 200


def test_a_taken_handle_is_409_and_a_second_member_gets_a_numbered_one(client, anon_client):
    assert client.get("/api/me").json()["handle"] == "maya-k"
    other = second_member(anon_client)
    assert other.get("/api/me").json()["handle"] == "maya-k-2"
    assert other.patch("/api/me", json={"handle": "maya-k"}).status_code == 409
    assert other.get("/api/me").json()["handle"] == "maya-k-2"
    assert other.patch("/api/me", json={"handle": "maya-k-2"}).status_code == 200  # your own is not taken


def test_members_without_a_handle_get_one_at_startup(client, engine):
    with Session(engine) as s, s.begin():
        s.add(User(user_id=uuid.uuid4(), display_name="Old Member"))
        s.add(User(user_id=uuid.uuid4(), display_name="Old Member"))
        ProfileRepository(s).backfill_handles()
        handles = set(s.scalars(select(User.handle).where(User.display_name == "Old Member")))
    assert handles == {"old-member", "old-member-2"}


def test_unknown_handle_is_404(anon_client):
    for path in ("", "/activity", "/reviews", "/lists", "/shelves/seen"):
        assert anon_client.get(f"/api/members/nobody{path}").status_code == 404


# ------------------------------------------------------------ favourites


def test_favourites_must_be_paintings_you_have_seen(client):
    mark(client, MAJA, seen=True)
    mark(client, MENINAS, liked=True)  # liked, never seen
    assert client.put("/api/me/favourites", json={"painting_ids": [MAJA, MENINAS]}).status_code == 409
    assert client.put("/api/me/favourites", json={"painting_ids": [WITCHES]}).status_code == 409
    assert client.put("/api/me/favourites", json={"painting_ids": ["Q0"]}).status_code == 404
    assert client.get("/api/members/maya-k").json()["favourites"] == []
    assert client.put("/api/me/favourites", json={"painting_ids": [MAJA]}).status_code == 200


def test_favourites_are_at_most_four_and_distinct_and_keep_their_order(client):
    four = [MAJA, THIRD_OF_MAY, WITCHES, MENINAS]
    for p in four:
        mark(client, p, seen=True)
    assert client.put("/api/me/favourites", json={"painting_ids": [*four, MAJA]}).status_code == 422
    assert client.put("/api/me/favourites", json={"painting_ids": [MAJA, MAJA]}).status_code == 422
    done = client.put("/api/me/favourites", json={"painting_ids": list(reversed(four))})
    assert [f["painting_id"] for f in done.json()] == list(reversed(four))
    assert client.put("/api/me/favourites", json={"painting_ids": []}).json() == []


def test_the_banner_is_one_of_the_favourites(client):
    mark(client, MAJA, seen=True)
    mark(client, MENINAS, seen=True)
    client.put("/api/me/favourites", json={"painting_ids": [MAJA]})
    assert client.patch("/api/me", json={"banner_painting_id": MENINAS}).status_code == 409
    assert client.patch("/api/me", json={"banner_painting_id": MAJA}).status_code == 200
    client.put("/api/me/favourites", json={"painting_ids": [MENINAS]})
    assert client.get("/api/members/maya-k").json()["banner_painting_id"] is None
    client.put("/api/me/favourites", json={"painting_ids": [MENINAS]})
    client.patch("/api/me", json={"banner_painting_id": MENINAS})
    assert client.patch("/api/me", json={"banner_painting_id": None}).status_code == 200
    assert client.get("/api/members/maya-k").json()["banner_painting_id"] is None


def test_unmarking_a_painting_seen_removes_it_from_favourites_and_the_banner(client):
    """Favourites come from paintings you have seen: saving the profile must keep working."""
    mark(client, MAJA, seen=True)
    mark(client, MENINAS, seen=True)
    client.put("/api/me/favourites", json={"painting_ids": [MAJA, MENINAS]})
    client.patch("/api/me", json={"banner_painting_id": MAJA})
    mark(client, MAJA, seen=False)
    profile = client.get("/api/members/maya-k").json()
    assert [f["painting_id"] for f in profile["favourites"]] == [MENINAS]
    assert profile["banner_painting_id"] is None
    assert client.put("/api/me/favourites", json={"painting_ids": [MENINAS]}).status_code == 200


def test_me_keeps_the_linked_providers_and_last_sign_in(client):
    me = client.get("/api/me").json()
    assert [a["provider"] for a in me["oauth_accounts"]] == ["google"]
    assert me["last_login_at"] is not None


# --------------------------------------------------------------- shelves


def fill(client):
    mark(client, MAJA, seen=True, seen_how="in-person", seen_on="2026-12-01", rating=4.5, liked=True)
    mark(client, THIRD_OF_MAY, seen=True, seen_how="online", seen_on="2026-12-10", rating=5)
    mark(client, MENINAS, liked=True, watchlist=True)
    mark(client, WITCHES, rating=3)
    client.post(f"/api/paintings/{MAJA}/reviews", json={"text": "Glows."})
    created = client.post("/api/me/lists", json={"name": "Prado"}).json()
    client.put(f"/api/me/lists/{created['id']}/paintings/{MAJA}")
    client.post(f"/api/me/paintings/{MAJA}/views")
    client.post(f"/api/me/paintings/{MENINAS}/views")
    client.post(f"/api/me/paintings/{MENINAS}/views")


def test_each_shelf_matches_the_saved_state(client):
    fill(client)
    shelf = lambda kind: client.get(f"/api/members/maya-k/shelves/{kind}").json()
    assert ids(shelf("seen")) == [THIRD_OF_MAY, MAJA]  # newest seen_on first
    assert [(i["seen_how"], i["seen_on"], i["rating"]) for i in shelf("seen")] == [
        ("online", "2026-12-10", 5.0), ("in-person", "2026-12-01", 4.5),
    ]
    assert sorted(ids(shelf("liked"))) == sorted([MAJA, MENINAS])
    assert [(i["painting"]["painting_id"], i["rating"]) for i in shelf("rated")] == [
        (THIRD_OF_MAY, 5.0), (MAJA, 4.5), (WITCHES, 3.0),
    ]
    assert ids(shelf("watchlist")) == [MENINAS]
    viewed = shelf("viewed")
    assert [(i["painting"]["painting_id"], i["view_count"]) for i in viewed] == [(MENINAS, 2), (MAJA, 1)]

    reviews = client.get("/api/members/maya-k/reviews").json()
    assert [(r["painting"]["painting_id"], r["text"], r["rating"], r["seen_how"]) for r in reviews] == [
        (MAJA, "Glows.", 4.5, "in-person")
    ]
    lists = client.get("/api/members/maya-k/lists").json()
    assert [(l["name"], l["painting_count"], [p["painting_id"] for p in l["paintings"]]) for l in lists] == [
        ("Prado", 1, [MAJA])
    ]


def test_profile_counts_histogram_and_split(client):
    fill(client)
    profile = client.get("/api/members/maya-k").json()
    assert profile["counts"] == {
        "seen": 2, "liked": 2, "rated": 3, "reviews": 1, "lists": 1, "watchlist": 1, "viewed": 2,
    }
    # 3 -> bucket 5, 4.5 -> bucket 8, 5 -> bucket 9
    assert profile["histogram"] == [0, 0, 0, 0, 0, 1, 0, 0, 1, 1]
    assert (profile["in_person"], profile["online"]) == (1, 1)


def test_histogram_buckets_are_half_stars(client):
    mark(client, MAJA, rating=0.5)
    mark(client, MENINAS, rating=5)
    assert client.get("/api/members/maya-k").json()["histogram"] == [1, 0, 0, 0, 0, 0, 0, 0, 0, 1]


def test_seen_liked_rated_reviews_lists_are_public(client, anon_client):
    fill(client)
    anon_client.cookies.clear()
    for path in ("", "/activity", "/reviews", "/lists", "/shelves/seen", "/shelves/liked", "/shelves/rated"):
        assert anon_client.get(f"/api/members/maya-k{path}").status_code == 200, path
    visitor = anon_client.get("/api/members/maya-k").json()
    assert visitor["is_owner"] is False
    assert visitor["counts"]["watchlist"] is None and visitor["counts"]["viewed"] is None
    assert (visitor["counts"]["seen"], visitor["counts"]["rated"]) == (2, 3)


def test_watchlist_and_viewed_are_refused_to_everyone_but_the_owner(client, anon_client):
    fill(client)
    for kind in ("watchlist", "viewed"):
        assert client.get(f"/api/members/maya-k/shelves/{kind}").status_code == 200
    other = second_member(anon_client)
    for kind in ("watchlist", "viewed"):
        assert other.get(f"/api/members/maya-k/shelves/{kind}").status_code == 404
    other.cookies.clear()
    for kind in ("watchlist", "viewed"):
        assert other.get(f"/api/members/maya-k/shelves/{kind}").status_code == 404
    assert other.get("/api/members/maya-k/shelves/dislikes").status_code == 404


def test_review_authors_link_to_their_profile(client):
    client.post(f"/api/paintings/{MAJA}/reviews", json={"text": "Glows."})
    assert client.get(f"/api/paintings/{MAJA}/reviews").json()[0]["author_handle"] == "maya-k"


# -------------------------------------------------------------- activity


def kinds(client, handle="maya-k"):
    return [(a["kind"], a["painting"]["painting_id"], a["rating"]) for a in client.get(f"/api/members/{handle}/activity").json()]


def test_activity_is_newest_first_and_hides_undo_events(client):
    mark(client, MAJA, seen=True)
    mark(client, MAJA, liked=True)
    mark(client, MENINAS, liked=True)
    mark(client, MENINAS, liked=False)  # UNLIKE: hidden, the earlier LIKE stays
    mark(client, WITCHES, seen=True)
    mark(client, WITCHES, seen=False)
    mark(client, THIRD_OF_MAY, rating=4)
    mark(client, THIRD_OF_MAY, rating=None)  # cleared rating: hidden
    client.post(f"/api/paintings/{MAJA}/reviews", json={"text": "x"})
    review = client.get(f"/api/paintings/{MAJA}/reviews").json()[0]
    client.delete(f"/api/reviews/{review['id']}")  # UNREVIEW: hidden
    assert kinds(client) == [
        ("review", MAJA, None), ("rate", THIRD_OF_MAY, 4.0), ("seen", WITCHES, None),
        ("like", MENINAS, None), ("like", MAJA, None), ("seen", MAJA, None),
    ]


def test_activity_lines_carry_how_it_was_seen_and_the_review_rating(client):
    mark(client, MAJA, seen=True, seen_how="online", rating=4.5)
    client.post(f"/api/paintings/{MAJA}/reviews", json={"text": "x"})
    by_kind = {a["kind"]: a for a in client.get("/api/members/maya-k/activity").json()}
    assert by_kind["seen"]["seen_how"] == "online"
    assert (by_kind["review"]["rating"], by_kind["rate"]["rating"]) == (4.5, 4.5)
    assert by_kind["seen"]["rating"] is None  # only rate and review events carry one


def test_activity_collapses_repeats_on_the_same_day_but_not_across_days(client, engine):
    mark(client, MAJA, rating=3)
    mark(client, MAJA, rating=4)
    mark(client, MAJA, rating=4.5)
    got = kinds(client)
    assert got == [("rate", MAJA, 4.5)]
    # the same painting rated again on another day is a separate entry
    with Session(engine) as s, s.begin():
        yesterday = datetime.now(UTC) - timedelta(days=2)
        s.add(UserPaintingInteraction(
            user_id=s.scalar(select(User.user_id)), painting_id=MAJA,
            event_type=InteractionType.RATE, rating=2, created_at=yesterday,
        ))
    assert kinds(client) == [("rate", MAJA, 4.5), ("rate", MAJA, 2.0)]


def test_activity_never_shows_views_and_hides_the_watchlist_from_visitors(client, anon_client):
    mark(client, MAJA, watchlist=True)
    client.post(f"/api/me/paintings/{MENINAS}/views")
    assert kinds(client) == [("watchlist", MAJA, None)]
    anon_client.cookies.clear()
    assert kinds(anon_client) == []
    assert kinds(second_member(anon_client)) == []


def test_activity_pages(client):
    for p in (MAJA, MENINAS, WITCHES):
        mark(client, p, liked=True)
    page = client.get("/api/members/maya-k/activity", params={"limit": 2, "offset": 1}).json()
    assert [a["painting"]["painting_id"] for a in page] == [MENINAS, MAJA]


def test_list_activity_names_the_list(client):
    created = client.post("/api/me/lists", json={"name": "Prado"}).json()
    client.put(f"/api/me/lists/{created['id']}/paintings/{MAJA}")
    assert client.get("/api/members/maya-k/activity").json()[0]["list_name"] == "Prado"


# ----------------------------------------------------------------- views


def test_each_page_open_records_one_view(client, engine):
    assert client.post(f"/api/me/paintings/{MAJA}/views").status_code == 204
    with Session(engine) as s:
        state = s.scalars(select(UserPaintingState)).one()
        assert (state.view_count, state.seen, state.last_seen_at is not None) == (1, False, True)
        assert [e.event_type for e in s.scalars(select(UserPaintingInteraction))] == [InteractionType.VIEW]
    client.post(f"/api/me/paintings/{MAJA}/views")
    with Session(engine) as s:
        assert s.scalars(select(UserPaintingState)).one().view_count == 2
        assert len(list(s.scalars(select(UserPaintingInteraction)))) == 2


def test_views_keep_the_rest_of_the_state(client):
    mark(client, MAJA, seen=True, rating=4)
    client.post(f"/api/me/paintings/{MAJA}/views")
    assert client.get(f"/api/me/paintings/{MAJA}").json()["rating"] == 4.0


def test_views_need_sign_in_and_a_known_painting(client, anon_client):
    assert client.post("/api/me/paintings/Q0/views").status_code == 404
    anon_client.cookies.clear()
    assert anon_client.post(f"/api/me/paintings/{MAJA}/views").status_code == 401


# --------------------------------------------------------------- picture


def test_an_uploaded_picture_replaces_the_provider_one_and_can_be_removed(client, tmp_path):
    provider = client.get("/api/me").json()["avatar_url"]
    assert provider.startswith("https://") and client.get("/api/me").json()["uploaded_picture"] is False
    first = client.post("/api/me/picture", files={"file": ("me.png", PNG, "image/png")})
    assert first.status_code == 200
    url = first.json()["avatar_url"]
    assert url.startswith("/images/members/") and url.endswith(".png")
    assert (tmp_path / "members" / url.rsplit("/", 1)[1]).read_bytes() == PNG
    assert client.get("/api/members/maya-k").json()["avatar_url"] == url

    second = client.post("/api/me/picture", files={"file": ("me.png", b"\xff\xd8\xff" + b"\x00" * 9)}).json()
    assert second["avatar_url"] != url and second["avatar_url"].endswith(".jpg")
    assert [f.name for f in (tmp_path / "members").iterdir()] == [second["avatar_url"].rsplit("/", 1)[1]]

    removed = client.delete("/api/me/picture").json()
    assert (removed["avatar_url"], removed["uploaded_picture"]) == (provider, False)
    assert list((tmp_path / "members").iterdir()) == []


@pytest.mark.parametrize("name,data,status", [
    ("note.png", b"just text, named like an image", 415),
    ("logo.svg", b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", 415),
    ("big.png", PNG + b"\x00" * (2 * 1024 * 1024), 413),
    ("empty.png", b"", 415),
])
def test_pictures_that_are_not_small_images_are_refused(client, tmp_path, name, data, status):
    assert client.post("/api/me/picture", files={"file": (name, data)}).status_code == status
    assert client.get("/api/me").json()["uploaded_picture"] is False
    assert not (tmp_path / "members").exists() or list((tmp_path / "members").iterdir()) == []


def test_webp_is_accepted(client):
    webp = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 20
    assert client.post("/api/me/picture", files={"file": ("a.webp", webp)}).json()["avatar_url"].endswith(".webp")

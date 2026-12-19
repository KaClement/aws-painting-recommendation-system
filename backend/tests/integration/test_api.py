"""Intent: the catalogue API of the task's brief: filters on /api/paintings,
joins on artists and museums, the /similar route, stats and health."""
from sqlalchemy import text

from backend.controllers import app as app_module


def ids(response):
    assert response.status_code == 200
    return [p["painting_id"] for p in response.json()]


def test_style_filter_returns_only_that_style(client):
    assert ids(client.get("/api/paintings", params={"style": "romanticism"})) == ["Q152867"]


def test_filters_combine_with_and(client):
    r = client.get("/api/paintings", params={"museum_id": "Q160112", "artist_id": "Q5432"})
    assert ids(r) == ["Q152867", "Q1091086"]  # ordered by name; Las Meninas is another artist


def test_subject_and_q_filters(client):
    assert ids(client.get("/api/paintings", params={"subject": "portrait"})) == ["Q152867", "Q1173"]
    # q matches the artist's name as well as the painting's
    assert ids(client.get("/api/paintings", params={"q": "velázquez"})) == ["Q1173"]
    assert ids(client.get("/api/paintings", params={"q": "sabbath"})) == ["Q2736334"]


def test_unknown_style_is_an_empty_list_not_an_error(client):
    assert ids(client.get("/api/paintings", params={"style": "Cubism"})) == []


def test_percent_in_filter_is_literal(client):
    assert ids(client.get("/api/paintings", params={"q": "%"})) == []


def test_artist_paintings_are_joined_on_artist_id(client):
    r = client.get("/api/artists/Q297/paintings")
    assert ids(r) == ["Q1173"]
    assert ids(client.get("/api/artists/Q5432/paintings")) == ["Q152867", "Q1091086", "Q2736334"]
    assert client.get("/api/artists/Q0/paintings").status_code == 404


def test_painting_detail_embeds_artist_and_museum(client):
    body = client.get("/api/paintings/Q152867").json()
    assert body["artist"]["full_name"] == "Francisco Goya"
    assert body["artist"]["birth"] == 1746
    assert body["museum"]["name"] == "Museo del Prado"
    assert body["museum"]["country"] == "Spain"
    assert body["year"] == 1795
    assert client.get("/api/paintings/Q0").status_code == 404


def test_image_url_only_when_the_file_is_on_disk(client, tmp_path):
    assert client.get("/api/paintings/Q152867").json()["image_url"] is None
    (tmp_path / "Q152867.jpg").write_bytes(b"\xff\xd8")
    assert client.get("/api/paintings/Q152867").json()["image_url"] == "/images/Q152867.jpg"


def test_similar_keeps_the_recommenders_order_and_drops_unknown_ids(client):
    class Fake:
        def similar_paintings(self, painting_id, limit):
            return ["Q1173", "Q404", "Q152867", "Q1091086", "Q1173"]

    app_module.app.dependency_overrides[app_module.get_recommendation_service] = lambda: Fake()
    r = client.get("/api/paintings/Q152867/similar")
    assert ids(r) == ["Q1173", "Q152867", "Q1091086"]
    assert client.get("/api/paintings/Q0/similar").status_code == 404


def test_artists_and_museums_carry_their_painting_counts(client):
    artists = {a["artist_id"]: a["painting_count"] for a in client.get("/api/artists").json()}
    assert artists == {"Q5432": 3, "Q297": 1}
    museums = {m["museum_id"]: m["painting_count"] for m in client.get("/api/museums").json()}
    assert museums == {"Q160112": 3, "Q386570": 1}
    assert ids(client.get("/api/museums/Q386570/paintings")) == ["Q2736334"]


def test_stats_and_health(client):
    assert client.get("/api/stats").json() == {"paintings": 4, "artists": 2, "museums": 2}
    assert client.get("/api/health").json() == {"status": "ok"}


def test_museum_map_lists_museums_with_coordinates_and_their_paintings(client):
    """The map brief: GET /api/museums/map returns each museum with coordinates, its count and paintings."""
    r = client.get("/api/museums/map")
    assert r.status_code == 200
    prado = next(m for m in r.json() if m["museum_id"] == "Q160112")
    assert (prado["name"], prado["city"], prado["lat"], prado["lon"], prado["painting_count"]) == (
        "Museo del Prado", "Madrid", 40.413888888, -3.692222222, 3
    )
    # by year: Las Meninas (1656), La maja desnuda (1795), The Third of May (1814)
    assert [(p["painting_id"], p["artist_id"], p["artist_name"], p["year"]) for p in prado["paintings"]] == [
        ("Q1173", "Q297", "Diego Velázquez", 1656),
        ("Q152867", "Q5432", "Francisco Goya", 1795),
        ("Q1091086", "Q5432", "Francisco Goya", 1814),
    ]


def test_museum_map_leaves_out_museums_without_coordinates(client, engine):
    with engine.begin() as c:
        c.execute(text("UPDATE museums SET lat = NULL, lon = NULL WHERE museum_id = 'Q386570'"))
    assert [m["museum_id"] for m in client.get("/api/museums/map").json()] == ["Q160112"]


def test_museum_and_museum_list_carry_lat_and_lon(client):
    assert client.get("/api/museums/Q386570").json()["lat"] == 40.436911
    assert {m["museum_id"]: m["lon"] for m in client.get("/api/museums").json()} == {
        "Q160112": -3.692222222, "Q386570": -3.685848
    }

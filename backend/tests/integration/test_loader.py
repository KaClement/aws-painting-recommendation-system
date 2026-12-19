"""Intent: scripts/load_wikidata.py upserts by QID and never drops tables, so a re-run
keeps users and interactions; by default it loads the paintings with the most Wikipedia
sitelinks across all painters, asking Wikidata in batches, and --artist still loads one
painter's. Rows are built from real Wikidata answers (fixtures/wikidata_goya.json and
fixtures/wikidata_top.json, saved from the live query service)."""
import json
import re
import sys
import uuid
from pathlib import Path

import pytest
import requests
from sqlalchemy import func, select, text
from sqlalchemy.orm import sessionmaker

from backend.models.models import (
    Artist, InteractionType, Museum, Painting, User, UserPaintingInteraction,
)
from scripts import load_wikidata as loader

FIXTURES = Path(__file__).parents[1] / "fixtures"
GOYA = json.loads((FIXTURES / "wikidata_goya.json").read_text())
TOP = json.loads((FIXTURES / "wikidata_top.json").read_text())


class FakeResponse:
    status_code = 200
    headers: dict = {}

    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


def answer(query):
    """The saved live answer to `query`; a VALUES query gets the saved rows for its QIDs."""
    if "hint:rangeSafe" in query:  # one sitelink band, saved by its lower bound
        return TOP["bands"][re.search(r"\?sitelinks >= (\d+)", query).group(1)]
    if "wdt:P170 wd:" in query:  # one painter's paintings
        return GOYA["paintings"]
    var, qids = re.search(r"VALUES \?(\w+) \{([^}]*)\}", query).groups()
    saved = {"painting": [TOP["paintings"]], "artist": [GOYA["artist"], TOP["artists"]],
             "museum": [GOYA["museums"], TOP["museums"]]}[var]
    wanted = qids.replace("wd:", "").split()
    rows, source = [], {}
    for a in saved:
        for row in a["results"]["bindings"]:
            q = row[var]["value"].rsplit("/", 1)[1]
            # a QID saved in both files (the Prado) answers from the first only
            if q in wanted and source.setdefault(q, id(a)) == id(a):
                rows.append(row)
    return {"head": saved[0]["head"], "results": {"bindings": rows}}


@pytest.fixture
def wikidata(monkeypatch, engine, tmp_path):
    """Answer the loader's SPARQL queries from the saved answers; record the queries sent."""
    queries = []

    def get(url, params=None, **kwargs):
        queries.append(params["query"])
        return FakeResponse(answer(params["query"]))

    def download(link, dest):
        dest.write_bytes(b"\xff\xd8 jpeg")
        return True

    monkeypatch.setattr(loader.requests, "get", get)
    monkeypatch.setattr(loader, "download_image", download)
    monkeypatch.setattr(loader, "engine", engine)
    monkeypatch.setattr(loader, "SessionLocal", sessionmaker(engine, expire_on_commit=False))
    monkeypatch.setattr(loader, "IMAGES_DIR", tmp_path / "images")
    monkeypatch.setattr(sys, "argv", ["load_wikidata"])
    return queries


def run_loader(*args):
    sys.argv = ["load_wikidata", *args]
    loader.main()


def test_default_run_loads_the_most_linked_paintings_of_all_painters(wikidata, engine, monkeypatch):
    """The ask: the most popular paintings across painters, from Wikidata in batches."""
    monkeypatch.setattr(loader, "VALUES_BATCH", 5)
    run_loader("--limit", "12")
    with sessionmaker(engine)() as s:
        # The 12 with the most sitelinks among the 25 in the two top bands. The Kiss
        # (Q698487) ties L'Origine du monde (Q334138) at 51 and loses on the higher QID.
        assert set(s.scalars(select(Painting.painting_id))) == {
            "Q12418", "Q45585", "Q185372", "Q175036", "Q29530", "Q219831",
            "Q208758", "Q151047", "Q154469", "Q328523", "Q1752990", "Q334138",
        }
        mona_lisa = s.get(Painting, "Q12418")
        assert (mona_lisa.name, mona_lisa.year, mona_lisa.artist.full_name, mona_lisa.museum.name) == (
            "Mona Lisa", 1503, "Leonardo da Vinci", "Department of Paintings of the Louvre"
        )
        guernica = s.get(Painting, "Q175036")
        assert (guernica.artist.full_name, guernica.museum.city) == ("Pablo Picasso", "Madrid")
        assert s.scalar(select(func.count()).select_from(Artist)) == 11  # van Gogh painted two
    # 5 + 20 paintings reach 12, so no lower band is read
    assert len([q for q in wikidata if "hint:rangeSafe" in q]) == 2
    values = [re.search(r"VALUES \?\w+ \{([^}]*)\}", q).group(1) for q in wikidata if "VALUES" in q]
    assert max(len(v.split()) for v in values) == 5


def test_loads_ten_goya_paintings_with_their_details(wikidata, engine, tmp_path):
    run_loader("--artist", "Q5432")
    with sessionmaker(engine)() as s:
        paintings = s.scalars(select(Painting)).all()
        assert len(paintings) == 10
        third_of_may = s.get(Painting, "Q1091086")
        assert (third_of_may.name, third_of_may.year, third_of_may.artist_id) == ("The Third of May 1808", 1814, "Q5432")
        prado = s.get(Museum, "Q160112")
        assert (prado.name, prado.city, prado.country) == ("Museo del Prado", "Madrid", "Spain")
        # Wikidata's Point(<lon> <lat>) is stored as lat, lon
        assert (prado.lat, prado.lon) == (40.413888888, -3.692222222)
        goya = s.get(Artist, "Q5432")
        assert (goya.full_name, goya.birth, goya.death) == ("Francisco Goya", 1746, 1828)
    assert len(list((tmp_path / "images").glob("Q*.jpg"))) == 10


def test_rerun_keeps_users_interactions_and_does_not_duplicate(wikidata, engine):
    run_loader("--artist", "Q5432")
    user_id = uuid.uuid4()
    with sessionmaker(engine).begin() as s:
        s.add(User(user_id=user_id, display_name="Ada"))
        s.flush()
        s.add(UserPaintingInteraction(user_id=user_id, painting_id="Q1091086", event_type=InteractionType.LIKE))

    run_loader("--artist", "Q5432")

    with sessionmaker(engine)() as s:
        assert s.get(User, user_id).display_name == "Ada"
        assert len(s.scalars(select(UserPaintingInteraction)).all()) == 1
        assert len(s.scalars(select(Painting)).all()) == 10


def test_artist_option_asks_for_that_painter_only(wikidata):
    run_loader("--artist", "Q5593")
    assert all("wd:Q5593" in q for q in wikidata if "VALUES ?artist" in q or "wdt:P170" in q)
    assert not any("wd:Q5432" in q for q in wikidata)


def test_wikidata_outage_keeps_an_already_loaded_catalogue(wikidata, monkeypatch, capsys):
    run_loader("--artist", "Q5432")

    def down(*a, **k):
        raise requests.ConnectionError("offline")

    monkeypatch.setattr(loader.requests, "get", down)
    run_loader()
    assert "keeping the 10 paintings already loaded" in capsys.readouterr().out


def test_wikidata_outage_on_an_empty_database_fails_loudly(wikidata, monkeypatch):
    def down(*a, **k):
        raise requests.ConnectionError("offline")

    monkeypatch.setattr(loader.requests, "get", down)
    with pytest.raises(requests.ConnectionError):
        run_loader()


def test_a_museum_without_coordinates_of_its_own_takes_its_parents():
    """Wikidata's coordinates of the museum, else of its part of, location or parent organisation."""
    own = {"coord": "Point(-3.692222222 40.413888888)", "parentCoord": "Point(-3.6925 40.413889)"}
    assert loader.coordinates(own) == (40.413888888, -3.692222222)
    assert loader.coordinates({"parentCoord": "Point(-73.984166666 40.754722222)"}) == (40.754722222, -73.984166666)
    assert loader.coordinates({}) is None


def test_loader_adds_the_coordinate_columns_to_an_older_database(wikidata, engine):
    with engine.begin() as c:
        c.execute(text("ALTER TABLE museums DROP COLUMN lat, DROP COLUMN lon"))
    run_loader("--artist", "Q5432")
    with sessionmaker(engine)() as s:
        assert s.get(Museum, "Q386570").lat == 40.436911

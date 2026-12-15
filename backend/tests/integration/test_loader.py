"""Intent: scripts/load_wikidata.py upserts by QID and never drops tables, so a re-run
keeps users and interactions; rows are built from real Wikidata answers
(fixtures/wikidata_goya.json, saved from the live query service)."""
import json
import sys
import uuid
from pathlib import Path

import pytest
import requests
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from backend.models.models import (
    Artist, InteractionType, Museum, Painting, User, UserPaintingInteraction,
)
from scripts import load_wikidata as loader

FIXTURE = json.loads((Path(__file__).parents[1] / "fixtures" / "wikidata_goya.json").read_text())


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


@pytest.fixture
def wikidata(monkeypatch, engine, tmp_path):
    """Answer the three SPARQL queries from the saved fixture; record the queries sent."""
    queries = []

    def get(url, params=None, **kwargs):
        q = params["query"]
        queries.append(q)
        if "wdt:P31 wd:Q3305213" in q:
            return FakeResponse(FIXTURE["paintings"])
        if "VALUES ?artist" in q:
            return FakeResponse(FIXTURE["artist"])
        return FakeResponse(FIXTURE["museums"])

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


def test_loads_ten_goya_paintings_with_their_details(wikidata, engine, tmp_path):
    run_loader()
    with sessionmaker(engine)() as s:
        paintings = s.scalars(select(Painting)).all()
        assert len(paintings) == 10
        third_of_may = s.get(Painting, "Q1091086")
        assert (third_of_may.name, third_of_may.year, third_of_may.artist_id) == ("The Third of May 1808", 1814, "Q5432")
        prado = s.get(Museum, "Q160112")
        assert (prado.name, prado.city, prado.country) == ("Museo del Prado", "Madrid", "Spain")
        goya = s.get(Artist, "Q5432")
        assert (goya.full_name, goya.birth, goya.death) == ("Francisco Goya", 1746, 1828)
    assert len(list((tmp_path / "images").glob("Q*.jpg"))) == 10


def test_rerun_keeps_users_interactions_and_does_not_duplicate(wikidata, engine):
    run_loader()
    user_id = uuid.uuid4()
    with sessionmaker(engine).begin() as s:
        s.add(User(user_id=user_id, display_name="Ada"))
        s.flush()
        s.add(UserPaintingInteraction(user_id=user_id, painting_id="Q1091086", event_type=InteractionType.LIKE))

    run_loader()

    with sessionmaker(engine)() as s:
        assert s.get(User, user_id).display_name == "Ada"
        assert len(s.scalars(select(UserPaintingInteraction)).all()) == 1
        assert len(s.scalars(select(Painting)).all()) == 10


def test_artist_option_replaces_the_default_painter(wikidata):
    run_loader("--artist", "Q5593")
    assert all("wd:Q5593" in q for q in wikidata if "VALUES ?artist" in q or "wdt:P170" in q)
    assert not any("wd:Q5432" in q for q in wikidata)


def test_wikidata_outage_keeps_an_already_loaded_catalogue(wikidata, monkeypatch, capsys):
    run_loader()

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

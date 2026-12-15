import os

# Set before backend.config.db is imported; the tests use their own in-memory engine.
os.environ.setdefault("DATABASE_URL", "sqlite://")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.config.db import get_session
from backend.controllers import app as app_module
from backend.models.models import Artist, Base, Museum, Painting

# Rows as the loader wrote them from Wikidata (Goya, Q5432).
def _rows():
    """Fresh ORM objects per test: an instance can't be inserted into two sessions."""
    prado = Museum(museum_id="Q160112", name="Museo del Prado", address="Paseo del Prado, 28014 Madrid", city="Madrid")
    galdiano = Museum(museum_id="Q386570", name="Lázaro Galdiano Museum", address="Calle Serrano 122, 28006 Madrid", city="Madrid")
    goya = Artist(
        artist_id="Q5432", full_name="Francisco Goya", first_name="Francisco José", last_name="Goya",
        nationality="Spain", style="Romanticism, Rococo", birth=1746, death=1828,
    )
    velazquez = Artist(artist_id="Q297", full_name="Diego Velázquez", nationality="Spain", birth=1599, death=1660)

    def painting(qid, name, artist, museum, style, subject):
        return Painting(
            painting_id=qid, name=name, artist_id=artist, museum_id=museum, style=style, subject=subject,
            link=f"https://commons.wikimedia.org/wiki/Special:FilePath/{qid}.jpg",
        )

    paintings = [
        painting("Q152867", "La maja desnuda", "Q5432", "Q160112", "Romanticism", "nude, portrait"),
        painting("Q1091086", "The Third of May 1808", "Q5432", "Q160112", None, "history painting"),
        painting("Q2736334", "Witches' Sabbath", "Q5432", "Q386570", None, "fantastic art"),
        painting("Q1173", "Las Meninas", "Q297", "Q160112", "Baroque", "group portrait"),
    ]
    return [goya, velazquez, prado, galdiano], paintings


@pytest.fixture
def client(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session.begin() as s:
        parents, paintings = _rows()
        s.add_all(parents)
        s.flush()
        s.add_all(paintings)

    def override():
        with Session() as session:
            yield session

    monkeypatch.setattr(app_module, "IMAGES_DIR", tmp_path)
    app_module.app.dependency_overrides[get_session] = override
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()

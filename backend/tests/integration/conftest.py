"""Integration tests run on a throwaway Postgres, since the queries use Postgres behavior
(ILIKE, GROUP BY on whole tables). Start one with:

    docker run --rm -d -p 55432:5432 -e POSTGRES_PASSWORD=pw -e POSTGRES_DB=videre_test postgres:17-alpine
    export TEST_DATABASE_URL=postgresql+psycopg://postgres:pw@localhost:55432/videre_test

The tables are dropped and recreated for every test, so the database name must contain "test".
"""
import os

import pytest
from httpx import Request, Response
from fastapi.responses import RedirectResponse
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

TEST_URL = os.environ.get("TEST_DATABASE_URL")
if not TEST_URL or "test" not in (make_url(TEST_URL).database or ""):
    pytest.exit("Set TEST_DATABASE_URL to a throwaway Postgres whose database name contains 'test'.", returncode=2)
# backend.config.db builds its engine at import; it never connects in these tests.
os.environ["DATABASE_URL"] = TEST_URL

from backend.config.db import get_session
from backend.config import settings
from backend.controllers import app as app_module, auth as auth_module
from backend.models.models import Artist, Base, Museum, Painting

# Rows as the loader wrote them from Wikidata (Goya, Q5432).
def _rows():
    """Fresh ORM objects per test: an instance can't be inserted into two sessions."""
    prado = Museum(museum_id="Q160112", name="Museo del Prado", address="Paseo del Prado, 28014 Madrid", city="Madrid", country="Spain", lat=40.413888888, lon=-3.692222222)
    galdiano = Museum(museum_id="Q386570", name="Lázaro Galdiano Museum", address="Calle Serrano 122, 28006 Madrid", city="Madrid", country="Spain", lat=40.436911, lon=-3.685848)
    goya = Artist(
        artist_id="Q5432", full_name="Francisco Goya", first_name="Francisco José", last_name="Goya",
        nationality="Spain", style="Romanticism, Rococo", birth=1746, death=1828,
    )
    velazquez = Artist(artist_id="Q297", full_name="Diego Velázquez", nationality="Spain", birth=1599, death=1660)

    def painting(qid, name, artist, museum, style, subject, year):
        return Painting(
            painting_id=qid, name=name, artist_id=artist, museum_id=museum, style=style, subject=subject, year=year,
            link=f"https://commons.wikimedia.org/wiki/Special:FilePath/{qid}.jpg",
        )

    paintings = [
        painting("Q152867", "La maja desnuda", "Q5432", "Q160112", "Romanticism", "nude, portrait", 1795),
        painting("Q1091086", "The Third of May 1808", "Q5432", "Q160112", None, "history painting", 1814),
        painting("Q2736334", "Witches' Sabbath", "Q5432", "Q386570", None, "fantastic art", 1798),
        painting("Q1173", "Las Meninas", "Q297", "Q160112", "Baroque", "group portrait", 1656),
    ]
    return [goya, velazquez, prado, galdiano], paintings


@pytest.fixture
def engine():
    engine = create_engine(TEST_URL)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


class FakeProvider:
    """Stands in for the provider's network calls (consent, token exchange, profile reads)
    and nothing else: the routes, session cookie and database are the real ones."""

    def __init__(self, token=None, user=None, emails=None):
        self.token = token
        self.user = user
        self.emails = emails
        self.api_status = 200

    async def authorize_redirect(self, request, redirect_uri):
        self.redirect_uri = redirect_uri
        return RedirectResponse("https://provider.test/authorize")

    async def authorize_access_token(self, request):
        if self.token is None:
            raise RuntimeError("consent denied")
        return self.token

    async def get(self, path, token=None):
        if self.api_status != 200:
            return Response(self.api_status, json={"message": "API rate limit exceeded"}, request=Request("GET", path))
        return Response(200, json=self.user if path == "user" else self.emails, request=Request("GET", path))


# Profiles as the providers return them for one person.
GOOGLE_TOKEN = {"userinfo": {
    "sub": "112233445566778899001", "email": "maya@example.org", "email_verified": True,
    "name": "Maya K", "picture": "https://lh3.googleusercontent.com/a/maya",
}}
GITHUB_USER = {"id": 4172211, "login": "mayak", "name": "Maya K", "avatar_url": "https://avatars.githubusercontent.com/u/4172211"}
GITHUB_EMAILS = [
    {"email": "maya-old@example.org", "primary": False, "verified": True},
    {"email": "maya@example.org", "primary": True, "verified": True},
]


@pytest.fixture
def providers(anon_client):
    """Provider name -> FakeProvider the sign-in routes will use."""
    fakes = {
        "google": FakeProvider(token=GOOGLE_TOKEN),
        "github": FakeProvider(token={"access_token": "t"}, user=GITHUB_USER, emails=GITHUB_EMAILS),
    }

    def override(provider: str):
        return fakes[provider]

    app_module.app.dependency_overrides[auth_module.get_oauth_client] = override
    yield fakes


def sign_in(client, provider="google", next=None):
    params = {"next": next} if next else {}
    client.get(f"/api/auth/{provider}/login", params=params, follow_redirects=False)
    return client.get(f"/api/auth/{provider}/callback", follow_redirects=False)


@pytest.fixture
def client(anon_client, providers):
    """A TestClient signed in as one member; `anon_client` is the same app signed out."""
    assert sign_in(anon_client).status_code == 307
    return anon_client


@pytest.fixture
def anon_client(engine, tmp_path, monkeypatch):
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session.begin() as s:
        parents, paintings = _rows()
        s.add_all(parents)
        s.flush()
        s.add_all(paintings)

    def override():
        # Commits like backend.config.db.get_session, so writes persist across requests.
        with Session() as session:
            yield session
            session.commit()

    monkeypatch.setattr(settings, "IMAGES_DIR", tmp_path)
    app_module.app.dependency_overrides[get_session] = override
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()

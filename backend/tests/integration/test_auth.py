"""Intent: members sign in with Google or GitHub. Signed out, member routes answer 401 and the
reviews list stays readable; signed in, the same member comes back after sign out and in,
with their ratings."""
import json
import uuid
from base64 import b64encode

from itsdangerous import TimestampSigner
from sqlalchemy import select
from sqlalchemy.orm import Session

from fastapi.testclient import TestClient

from backend.config.members import _FORMER_STAND_IN_ID
from backend.controllers import app as app_module
from backend.models.models import OAuthAccount, User, UserPaintingState
from conftest import GOOGLE_TOKEN, sign_in

P = "Q152867"


def test_member_routes_answer_401_signed_out(anon_client):
    assert anon_client.get("/api/me").status_code == 401
    assert anon_client.get(f"/api/me/paintings/{P}").status_code == 401
    assert anon_client.put(f"/api/me/paintings/{P}", json={"rating": 4.5}).status_code == 401
    assert anon_client.post(f"/api/paintings/{P}/reviews", json={"text": "x"}).status_code == 401
    assert anon_client.get("/api/me/lists").status_code == 401


def test_guests_still_read_reviews_and_ratings(client, anon_client):
    client.post(f"/api/paintings/{P}/reviews", json={"text": "A frightening beauty."})
    anon_client.cookies.clear()
    reviews = anon_client.get(f"/api/paintings/{P}/reviews")
    assert reviews.status_code == 200
    assert [(r["text"], r["mine"]) for r in reviews.json()] == [("A frightening beauty.", False)]
    assert anon_client.get(f"/api/paintings/{P}/ratings").status_code == 200


def test_only_configured_providers_are_listed(anon_client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret")
    monkeypatch.delenv("GITHUB_CLIENT_ID", raising=False)
    monkeypatch.delenv("GITHUB_CLIENT_SECRET", raising=False)
    assert anon_client.get("/api/auth/providers").json() == ["google"]


def test_unconfigured_provider_login_is_404(anon_client, monkeypatch):
    monkeypatch.delenv("GITHUB_CLIENT_ID", raising=False)
    assert anon_client.get("/api/auth/github/login", follow_redirects=False).status_code == 404
    assert anon_client.get("/api/auth/nowhere/login", follow_redirects=False).status_code == 404


def test_login_sends_the_provider_the_proxied_callback(anon_client, providers):
    r = anon_client.get("/api/auth/google/login", follow_redirects=False)
    assert r.status_code == 307
    assert providers["google"].redirect_uri == "http://localhost:5173/api/auth/google/callback"


def test_google_sign_in_creates_the_member_and_a_hardened_cookie(anon_client, providers, engine):
    r = sign_in(anon_client, "google", next="/paintings/Q152867")
    assert r.status_code == 307 and r.headers["location"] == "/paintings/Q152867"
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "max-age=2592000" in cookie
    me = anon_client.get("/api/me").json()
    assert (me["display_name"], me["avatar_url"]) == ("Maya K", "https://lh3.googleusercontent.com/a/maya")
    with Session(engine) as s:
        user = s.get(User, uuid.UUID(me["user_id"]))
        assert user.email == "maya@example.org" and user.last_login_at is not None
        assert s.scalars(select(OAuthAccount.provider_user_id)).all() == ["112233445566778899001"]


def test_github_sign_in_uses_the_primary_verified_email(anon_client, providers, engine):
    sign_in(anon_client, "github")
    assert anon_client.get("/api/me").json()["display_name"] == "Maya K"
    with Session(engine) as s:
        assert s.scalar(select(User.email)) == "maya@example.org"


def test_github_without_a_verified_primary_email_is_refused(anon_client, providers):
    providers["github"].emails = [{"email": "maya@example.org", "primary": True, "verified": False}]
    r = sign_in(anon_client, "github")
    assert r.headers["location"] == "/?signin=failed"
    assert anon_client.get("/api/me").status_code == 401


def test_a_github_api_error_signs_nobody_in(anon_client, providers):
    providers["github"].api_status = 403
    r = sign_in(anon_client, "github")
    assert r.status_code == 307 and r.headers["location"] == "/?signin=failed"
    assert anon_client.get("/api/me").status_code == 401


def test_denied_consent_signs_nobody_in(anon_client, providers):
    providers["google"].token = None
    assert sign_in(anon_client).headers["location"] == "/?signin=failed"
    assert anon_client.get("/api/me").status_code == 401


def test_next_outside_the_site_is_ignored(anon_client, providers):
    for hostile in ("https://evil.example/", "//evil.example", "/\\evil.example", "evil"):
        assert sign_in(anon_client, next=hostile).headers["location"] == "/"
        anon_client.post("/api/auth/logout")


def test_rating_survives_sign_out_and_back_in(anon_client, providers):
    sign_in(anon_client)
    anon_client.put(f"/api/me/paintings/{P}", json={"rating": 4.5})
    assert anon_client.post("/api/auth/logout").status_code == 204
    assert anon_client.get(f"/api/me/paintings/{P}").status_code == 401
    sign_in(anon_client)
    assert anon_client.get(f"/api/me/paintings/{P}").json()["rating"] == 4.5


def test_other_provider_with_the_same_email_is_a_separate_member(anon_client, providers, engine):
    sign_in(anon_client, "google")
    anon_client.put(f"/api/me/paintings/{P}", json={"rating": 4.5})
    anon_client.post("/api/auth/logout")
    sign_in(anon_client, "github")
    assert anon_client.get(f"/api/me/paintings/{P}").json()["rating"] is None
    with Session(engine) as s:
        # users.email is unique, so the second member keeps the address only on its account.
        assert sorted(s.scalars(select(User.email)).all(), key=str) == [None, "maya@example.org"]
        assert s.scalars(select(OAuthAccount.provider_email)).all() == ["maya@example.org"] * 2


def test_a_cookie_signed_with_another_key_is_not_a_session(client):
    member_id = client.get("/api/me").json()["user_id"]
    for key in ("", "guess"):
        payload = b64encode(json.dumps({"user_id": member_id}).encode())
        forged = TimestampSigner(key).sign(payload).decode()
        client.cookies.clear()
        client.cookies.set("videre_session", forged)
        assert client.get("/api/me").status_code == 401


def test_google_without_a_verified_email_is_refused(anon_client, providers):
    providers["google"].token = {"userinfo": {**GOOGLE_TOKEN["userinfo"], "email_verified": False}}
    assert sign_in(anon_client).headers["location"] == "/?signin=failed"
    assert anon_client.get("/api/me").status_code == 401


def test_startup_deletes_the_stand_in_with_its_data(client, engine):
    with Session(engine) as s:
        s.add(User(user_id=_FORMER_STAND_IN_ID, display_name="you"))
        s.flush()
        s.add(UserPaintingState(user_id=_FORMER_STAND_IN_ID, painting_id=P, rating=3, reaction=0, seen=False,
                                watchlist=False, view_count=0, total_dwell_ms=0))
        s.commit()
    with TestClient(app_module.app):  # entering the client runs the app's startup
        pass
    with Session(engine) as s:
        assert s.get(User, _FORMER_STAND_IN_ID) is None
        assert s.scalars(select(UserPaintingState).where(UserPaintingState.user_id == _FORMER_STAND_IN_ID)).all() == []
        assert s.scalar(select(User.display_name)) == "Maya K"

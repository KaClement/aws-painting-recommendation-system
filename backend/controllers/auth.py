"""OAuth sign-in with Google (OpenID Connect) and GitHub, and the signed-in member.

The session cookie holds only the user id once sign-in is done; while a sign-in is
under way it also holds Authlib's state and the page to return to."""
from datetime import datetime, timezone
from typing import Annotated

from authlib.integrations.starlette_client import OAuth
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.config.members import SESSION_USER_KEY, CurrentMember
from backend.config.settings import PUBLIC_URL, provider_credentials
from backend.models.models import OAuthAccount, OAuthProvider, User
from backend.views.schemas import MeOut

router = APIRouter(prefix="/api")

PROVIDERS = [p.value for p in OAuthProvider]
NEXT_KEY = "next"

_oauth: OAuth | None = None


def _build_oauth() -> OAuth:
    oauth = OAuth()
    if creds := provider_credentials("google"):
        oauth.register(
            "google", client_id=creds[0], client_secret=creds[1],
            server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
            client_kwargs={"scope": "openid email profile"},
        )
    if creds := provider_credentials("github"):
        oauth.register(
            "github", client_id=creds[0], client_secret=creds[1],
            authorize_url="https://github.com/login/oauth/authorize",
            access_token_url="https://github.com/login/oauth/access_token",
            api_base_url="https://api.github.com/",
            client_kwargs={"scope": "read:user user:email"},
        )
    return oauth


def get_oauth_client(provider: str):
    """The Authlib client of a configured provider; 404 for any other name."""
    global _oauth
    if _oauth is None:
        _oauth = _build_oauth()
    client = _oauth.create_client(provider) if provider in PROVIDERS else None
    if client is None:
        raise HTTPException(404, "Unknown or unconfigured sign-in provider")
    return client


OAuthClient = Annotated[object, Depends(get_oauth_client)]


def safe_next(value: str | None) -> str:
    """Only a path on this site: `//host` and `/\\host` would leave it."""
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value
    return "/"


@router.get("/auth/providers", response_model=list[str])
def providers():
    return [p for p in PROVIDERS if provider_credentials(p)]


@router.get("/auth/{provider}/login")
async def login(provider: str, request: Request, client: OAuthClient, next: str | None = None):
    request.session[NEXT_KEY] = safe_next(next)
    return await client.authorize_redirect(request, f"{PUBLIC_URL}/api/auth/{provider}/callback")


async def _profile(provider: str, client, token: dict) -> dict:
    """Provider id, verified email, name and picture, or HTTPException."""
    if provider == "google":
        info = token.get("userinfo") or {}
        if not info.get("sub") or not info.get("email_verified"):
            raise HTTPException(400, "Google did not return a verified email")
        return {"id": info["sub"], "email": info["email"], "name": info.get("name") or info["email"],
                "picture": info.get("picture")}
    user = (await client.get("user", token=token)).json()
    emails = (await client.get("user/emails", token=token)).json()
    primary = next((e["email"] for e in emails if e.get("primary") and e.get("verified")), None)
    if primary is None:
        raise HTTPException(400, "GitHub has no verified primary email on this account")
    return {"id": str(user["id"]), "email": primary, "name": user.get("name") or user["login"],
            "picture": user.get("avatar_url")}


def upsert_member(session: Session, provider: str, profile: dict) -> User:
    # Accounts match on the provider's stable id, never on email.
    account = session.scalar(
        select(OAuthAccount).where(
            OAuthAccount.provider == OAuthProvider(provider), OAuthAccount.provider_user_id == profile["id"]
        )
    )
    now = datetime.now(timezone.utc)
    if account is None:
        # users.email is unique: when another member already has it (the same person
        # arriving through the other provider), this member keeps it only on the account.
        taken = session.scalar(select(User.user_id).where(User.email == profile["email"])) is not None
        user = User(email=None if taken else profile["email"])
        session.add(user)
        session.add(OAuthAccount(
            user=user, provider=OAuthProvider(provider), provider_user_id=profile["id"],
            provider_email=profile["email"],
        ))
    else:
        user = account.user
    user.display_name = profile["name"]
    user.avatar_url = profile["picture"]
    user.last_login_at = now
    session.flush()
    return user


@router.get("/auth/{provider}/callback")
async def callback(
    provider: str, request: Request, client: OAuthClient, session: Annotated[Session, Depends(get_session)]
):
    destination = safe_next(request.session.get(NEXT_KEY))
    try:
        token = await client.authorize_access_token(request)
    except Exception:
        # A denied consent, an expired state or a failed exchange all end up here.
        request.session.clear()
        return RedirectResponse("/?sign_in=failed")
    try:
        profile = await _profile(provider, client, token)
    except HTTPException:
        request.session.clear()
        return RedirectResponse("/?sign_in=failed")
    user = upsert_member(session, provider, profile)
    request.session.clear()
    request.session[SESSION_USER_KEY] = str(user.user_id)
    return RedirectResponse(destination)


@router.post("/auth/logout", status_code=204)
def logout(request: Request):
    request.session.clear()
    return Response(status_code=204)


@router.get("/me", response_model=MeOut)
def me(member: CurrentMember):
    return MeOut(id=str(member.user_id), display_name=member.display_name, avatar_url=member.avatar_url)

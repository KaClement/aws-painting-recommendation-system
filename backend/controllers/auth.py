"""OAuth sign-in with Google (OpenID Connect) and GitHub, and the signed-in member.

The session cookie holds only the user id once sign-in is done; while a sign-in is
under way it also holds Authlib's state and the page to return to."""
from typing import Annotated

from authlib.integrations.starlette_client import OAuth
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.config.members import SESSION_USER_KEY, CurrentMember
from backend.config.settings import PUBLIC_URL, provider_credentials
from backend.models.models import OAuthProvider
from backend.repositories.user_repository import UserRepository
from backend.views.schemas import UserCreate, UserOut

router = APIRouter(prefix="/api")

PROVIDERS = [p.value for p in OAuthProvider]
NEXT_KEY = "next"
# The landing page reads this parameter and says the sign-in did not work.
FAILED_URL = "/?signin=failed"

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


async def _profile(provider: str, client, token: dict) -> UserCreate:
    """The provider's answer as a UserCreate; raises on anything unusable."""
    if provider == "google":
        info = token.get("userinfo") or {}
        if not info.get("sub") or not info.get("email_verified"):
            raise ValueError("Google did not return a verified email")
        return UserCreate(
            provider=OAuthProvider.GOOGLE, provider_user_id=info["sub"], email=info["email"],
            display_name=info.get("name") or info["email"], avatar_url=info.get("picture"),
        )
    user_response = await client.get("user", token=token)
    user_response.raise_for_status()
    emails_response = await client.get("user/emails", token=token)
    emails_response.raise_for_status()
    user = user_response.json()
    primary = next((e["email"] for e in emails_response.json() if e.get("primary") and e.get("verified")), None)
    if primary is None:
        raise ValueError("GitHub has no verified primary email on this account")
    return UserCreate(
        provider=OAuthProvider.GITHUB, provider_user_id=str(user["id"]), email=primary,
        display_name=user.get("name") or user["login"], avatar_url=user.get("avatar_url"),
    )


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
        return RedirectResponse(FAILED_URL)
    try:
        profile = await _profile(provider, client, token)
    except Exception:
        # A provider API error, a network failure, or a profile we cannot use.
        request.session.clear()
        return RedirectResponse(FAILED_URL)
    user = UserRepository(session).get_or_create_from_oauth(profile)
    request.session.clear()
    request.session[SESSION_USER_KEY] = str(user.user_id)
    return RedirectResponse(destination)


@router.post("/auth/logout", status_code=204)
def logout(request: Request):
    request.session.clear()
    return Response(status_code=204)


@router.get("/me", response_model=UserOut)
def me(member: CurrentMember):
    return member

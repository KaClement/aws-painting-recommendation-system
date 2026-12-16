"""Who is making the request: the member named in the signed session cookie."""
import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy import delete
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.models.models import User

SESSION_USER_KEY = "user_id"

# The member every route acted for before sign-in existed. Its id is only kept so
# startup can delete it, with its ratings, reviews and lists (foreign keys cascade).
_FORMER_STAND_IN_ID = uuid.UUID("00000000-0000-4000-8000-00000000fe11")


def remove_stand_in_member(session: Session) -> None:
    session.execute(delete(User).where(User.user_id == _FORMER_STAND_IN_ID))


def get_optional_member(request: Request, session: Annotated[Session, Depends(get_session)]) -> User | None:
    raw = request.session.get(SESSION_USER_KEY)
    if not raw:
        return None
    try:
        return session.get(User, uuid.UUID(raw))
    except ValueError:
        return None


def get_current_member(member: Annotated[User | None, Depends(get_optional_member)]) -> User:
    if member is None:
        raise HTTPException(401, "Sign in to do that")
    return member


CurrentMember = Annotated[User, Depends(get_current_member)]
OptionalMember = Annotated[User | None, Depends(get_optional_member)]

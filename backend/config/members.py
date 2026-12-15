"""The stand-in member while OAuth is paused.

Sign-in replaces get_current_member, and only that function, so every member route
keeps working once it returns the signed-in user instead.
"""
import uuid
from typing import Annotated

from fastapi import Depends
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.models.models import User

STAND_IN_ID = uuid.UUID("00000000-0000-4000-8000-00000000fe11")
STAND_IN_NAME = "you"


def ensure_stand_in_member(session: Session) -> User:
    user = session.get(User, STAND_IN_ID)
    if user is not None:
        return user
    # Two requests can both miss the row; the primary key makes the second insert fail.
    try:
        with session.begin_nested():
            user = User(user_id=STAND_IN_ID, display_name=STAND_IN_NAME)
            session.add(user)
        return user
    except IntegrityError:
        return session.get(User, STAND_IN_ID)  # type: ignore[return-value]


def get_current_member(session: Annotated[Session, Depends(get_session)]) -> User:
    return ensure_stand_in_member(session)


CurrentMember = Annotated[User, Depends(get_current_member)]

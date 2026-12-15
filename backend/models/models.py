import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


# Primary keys are Wikidata QIDs ("Q1091086")


class Painting(Base):
    __tablename__ = "paintings"
    painting_id: Mapped[str] = mapped_column(String(), primary_key=True)
    name: Mapped[str | None] = mapped_column(String())
    artist_id: Mapped[str | None] = mapped_column(ForeignKey("artists.artist_id"))
    style: Mapped[str | None] = mapped_column(String())
    size: Mapped[str | None] = mapped_column(String())
    # year of creation (Wikidata P571), the first one when several are given
    year: Mapped[int | None] = mapped_column(Integer)
    museum_id: Mapped[str | None] = mapped_column(ForeignKey("museums.museum_id"))
    link: Mapped[str | None] = mapped_column(String())
    subject: Mapped[str | None] = mapped_column(String())

    artist: Mapped["Artist | None"] = relationship()
    museum: Mapped["Museum | None"] = relationship()


class Artist(Base):
    __tablename__ = "artists"
    artist_id: Mapped[str] = mapped_column(String(), primary_key=True)
    full_name: Mapped[str | None] = mapped_column(String())
    first_name: Mapped[str | None] = mapped_column(String())
    last_name: Mapped[str | None] = mapped_column(String())
    nationality: Mapped[str | None] = mapped_column(String())
    style: Mapped[str | None] = mapped_column(String())
    birth: Mapped[int | None] = mapped_column(Integer)
    death: Mapped[int | None] = mapped_column(Integer)


class Museum(Base):
    __tablename__ = "museums"
    museum_id: Mapped[str] = mapped_column(String(), primary_key=True)
    name: Mapped[str | None] = mapped_column(String())
    address: Mapped[str | None] = mapped_column(String())
    city: Mapped[str | None] = mapped_column(String())
    country: Mapped[str | None] = mapped_column(String())


# ---------------------------------------------------------------- users


class OAuthProvider(str, enum.Enum):
    GOOGLE = "google"
    GITHUB = "github"


class User(Base):
    """Profile only: login goes through third-party providers (no password)."""
    __tablename__ = "users"
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # nullable: some providers (GitHub) can hide the email
    email: Mapped[str | None] = mapped_column(String(), unique=True)
    display_name: Mapped[str | None] = mapped_column(String())
    avatar_url: Mapped[str | None] = mapped_column(String())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    oauth_accounts: Mapped[list["OAuthAccount"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    interactions: Mapped[list["UserPaintingInteraction"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class OAuthAccount(Base):
    """One row per provider linked to a user (a user can link Google AND GitHub)."""
    __tablename__ = "oauth_accounts"
    __table_args__ = (UniqueConstraint("provider", "provider_user_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[OAuthProvider] = mapped_column(Enum(OAuthProvider, name="oauth_provider"))
    # the provider's stable id ("sub"); never match accounts on email
    provider_user_id: Mapped[str] = mapped_column(String())
    provider_email: Mapped[str | None] = mapped_column(String())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="oauth_accounts")


# ---------------------------------------------------------- interactions


class InteractionType(str, enum.Enum):
    VIEW = "view"
    LIKE = "like"
    UNLIKE = "unlike"
    DISLIKE = "dislike"
    UNDISLIKE = "undislike"
    CLICK_LINK = "click_link"
    SHARE = "share"


class UserPaintingInteraction(Base):
    """Append-only event log (user <-> painting). Source of truth for the recommender."""
    __tablename__ = "user_painting_interactions"
    __table_args__ = (Index("ix_interactions_user_created", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.user_id", ondelete="CASCADE"))
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), index=True
    )
    event_type: Mapped[InteractionType] = mapped_column(
        Enum(InteractionType, name="interaction_type")
    )
    # time spent on the painting, set for VIEW events
    dwell_ms: Mapped[int | None] = mapped_column(Integer)
    session_id: Mapped[str | None] = mapped_column(String())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="interactions")
    painting: Mapped[Painting] = relationship()


class UserPaintingState(Base):
    """Current state per (user, painting), updated on each event.
    Avoids replaying like/unlike events to answer "did the user like this?"."""
    __tablename__ = "user_painting_state"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), primary_key=True, index=True
    )
    # -1 dislike, 0 neutral, 1 like
    reaction: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    view_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    total_dwell_ms: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

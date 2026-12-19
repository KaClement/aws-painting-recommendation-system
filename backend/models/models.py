import enum
import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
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
    # WGS84 degrees; null when Wikidata has no coordinates for the museum or its parent.
    lat: Mapped[float | None] = mapped_column(Float())
    lon: Mapped[float | None] = mapped_column(Float())


# ---------------------------------------------------------------- users


class OAuthProvider(str, enum.Enum):
    GOOGLE = "google"
    GITHUB = "github"


class User(Base):
    """Profile only: login goes through third-party providers (no password)."""
    __tablename__ = "users"
    __table_args__ = (Index("ix_users_handle", "handle", unique=True),)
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
    # public profile. handle is lowercase and unique (NULL only until the startup backfill
    # gives one to a member who signed up before profiles existed)
    handle: Mapped[str | None] = mapped_column(String(30))
    bio: Mapped[str | None] = mapped_column(String())
    # an uploaded picture ("/images/members/..."); wins over avatar_url, which the provider
    # refreshes on every sign-in
    picture_url: Mapped[str | None] = mapped_column(String())
    banner_painting_id: Mapped[str | None] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="SET NULL")
    )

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


class UserFavourite(Base):
    """The four paintings a member shows on their profile; position 1 to 4."""
    __tablename__ = "user_favourites"
    __table_args__ = (
        UniqueConstraint("user_id", "painting_id"),
        CheckConstraint("position BETWEEN 1 AND 4", name="ck_favourite_position"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), index=True
    )


# ---------------------------------------------------------- interactions


class InteractionType(str, enum.Enum):
    VIEW = "view"
    LIKE = "like"
    UNLIKE = "unlike"
    DISLIKE = "dislike"
    UNDISLIKE = "undislike"
    CLICK_LINK = "click_link"
    SHARE = "share"
    SEEN = "seen"
    UNSEEN = "unseen"
    WATCHLIST = "watchlist"
    UNWATCHLIST = "unwatchlist"
    # rating is set on the event; a cleared rating is a RATE with rating NULL
    RATE = "rate"
    REVIEW = "review"
    UNREVIEW = "unreview"
    # list_id is set on the event
    LIST_ADD = "list_add"
    LIST_REMOVE = "list_remove"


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
    # set for RATE events (NULL = rating cleared)
    rating: Mapped[float | None] = mapped_column(Numeric(2, 1, asdecimal=False))
    # set for LIST_ADD / LIST_REMOVE; no foreign key so the history outlives the list
    list_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="interactions")
    painting: Mapped[Painting] = relationship()


SEEN_HOW = ("in-person", "online")


class UserPaintingState(Base):
    """Current state per (user, painting), updated on each event.
    Avoids replaying like/unlike events to answer "did the user like this?"."""
    __tablename__ = "user_painting_state"
    __table_args__ = (
        CheckConstraint("rating IS NULL OR (rating >= 0.5 AND rating <= 5)", name="ck_state_rating_range"),
        CheckConstraint("seen_how IS NULL OR seen_how IN ('in-person', 'online')", name="ck_state_seen_how"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), primary_key=True, index=True
    )
    # -1 dislike, 0 neutral, 1 like
    reaction: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    # 0.5 to 5 in half steps (the API enforces the steps); NULL = not rated
    rating: Mapped[float | None] = mapped_column(Numeric(2, 1, asdecimal=False))
    seen: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    seen_how: Mapped[str | None] = mapped_column(String())
    seen_on: Mapped[date | None] = mapped_column(Date)
    watchlist: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    view_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    total_dwell_ms: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ------------------------------------------------- reviews and lists


class Review(Base):
    """One review per member and painting; posting again replaces the text."""
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("user_id", "painting_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.user_id", ondelete="CASCADE"))
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), index=True
    )
    text: Mapped[str] = mapped_column(String())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship()


class PaintingList(Base):
    __tablename__ = "lists"
    __table_args__ = (UniqueConstraint("user_id", "name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship()
    items: Mapped[list["ListItem"]] = relationship(
        order_by="ListItem.added_at, ListItem.painting_id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class ListItem(Base):
    __tablename__ = "list_items"

    list_id: Mapped[int] = mapped_column(
        ForeignKey("lists.id", ondelete="CASCADE"), primary_key=True
    )
    painting_id: Mapped[str] = mapped_column(
        ForeignKey("paintings.painting_id", ondelete="RESTRICT"), primary_key=True, index=True
    )
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

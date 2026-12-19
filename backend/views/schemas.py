""" for serializing and de-serializiong object.

so here, we receive json,and send json. we need to make sure these object serialize and deserialize with the correct types.

also it performs data validation with pydantic. """
import re
import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator, BaseModel, ConfigDict, EmailStr, Field, HttpUrl, PlainSerializer, field_validator,
)

from backend.models.models import OAuthProvider

# Validated as an http(s) URL, then kept as a plain str: the DB driver can't
# store pydantic's HttpUrl object, so model_dump() must give a str.
# PlainSerializer replaces HttpUrl's serializer, which would warn on a str.
HttpUrlStr = Annotated[
    HttpUrl,
    AfterValidator(str),
    PlainSerializer(lambda url: url, return_type=str),
]


class PaintingBase(BaseModel):
    """Fields shared by input and output schemas."""
    name: str | None = None
    artist_id: str | None = Field(examples=["Q5432"])
    style: str | None = None
    size: str | None = None
    year: int | None = None
    museum_id: str | None = Field(default=None, examples=["Q160112"])
    link: HttpUrlStr | None = None
    subject: str | None = Field(default=None, examples=["war"])


class PaintingCreate(PaintingBase):
    """Input (client -> server). painting_id is the Wikidata QID."""
    painting_id: str = Field(examples=["Q1091086"])


class ArtistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    artist_id: str
    full_name: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    nationality: str | None = None
    style: str | None = None
    birth: int | None = None
    death: int | None = None


class ArtistWithCount(ArtistOut):
    painting_count: int = 0


class MuseumOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    museum_id: str
    name: str | None = None
    address: str | None = None
    city: str | None = None
    country: str | None = None
    lat: float | None = None
    lon: float | None = None


class MuseumWithCount(MuseumOut):
    painting_count: int = 0


class MapPainting(BaseModel):
    """One painting in a museum's pin popup."""
    painting_id: str
    name: str | None = None
    artist_id: str | None = None
    artist_name: str | None = None
    year: int | None = None
    image_url: str | None = None


class MapMuseum(BaseModel):
    """Output of GET /api/museums/map: a museum with coordinates and everything its pin shows."""
    museum_id: str
    name: str | None = None
    city: str | None = None
    country: str | None = None
    lat: float
    lon: float
    painting_count: int
    paintings: list[MapPainting]


class PaintingOut(PaintingBase):
    """Output (server -> client). Built from ORM objects.
    `link` is the Wikimedia Commons file URL (the image credit points there);
    `image_url` is the local copy under /images, None when not downloaded."""
    model_config = ConfigDict(from_attributes=True)
    painting_id: str
    artist: ArtistOut | None = None
    museum: MuseumOut | None = None
    image_url: str | None = None


class StatsOut(BaseModel):
    paintings: int
    artists: int
    museums: int


class HealthOut(BaseModel):
    status: str



# ---------------------------------------------------------------- users


class UserBase(BaseModel):
    """Fields shared by input and output schemas."""
    display_name: str | None = Field(default=None, max_length=100, examples=["Ada Lovelace"])
    avatar_url: HttpUrlStr | None = None


class UserCreate(UserBase):
    """Input (OAuth callback -> server): the provider's userinfo, normalized.
    Used to find or create the User + OAuthAccount. No password: login is OAuth only."""
    provider: OAuthProvider
    # the provider's stable id ("sub" for Google, numeric id for GitHub)
    provider_user_id: str
    # nullable: GitHub can hide the email
    email: EmailStr | None = None


HANDLE_PATTERN = re.compile(r"[a-z0-9_-]{3,30}")
BIO_MAX = 300


class UserUpdate(BaseModel):
    """Input (client -> server) for PATCH /me: only the fields sent change, null or "" clears
    the bio. email is not editable (it comes from the provider) and the picture
    has its own route."""
    model_config = ConfigDict(extra="forbid")
    display_name: str | None = Field(default=None, max_length=100)
    handle: str | None = None
    bio: str | None = Field(default=None, max_length=BIO_MAX)
    banner_painting_id: str | None = None

    @field_validator("display_name")
    @classmethod
    def name_not_blank(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            raise ValueError("display_name must not be blank")
        return v.strip()

    @field_validator("handle")
    @classmethod
    def handle_shape(cls, v: str | None) -> str:
        v = (v or "").strip().lower()
        if not HANDLE_PATTERN.fullmatch(v):
            raise ValueError("handle must be 3 to 30 lowercase letters, digits, - or _")
        return v

    @field_validator("bio")
    @classmethod
    def blank_is_none(cls, v: str | None) -> str | None:
        return (v or "").strip() or None


class FavouritesUpdate(BaseModel):
    """Input of PUT /me/favourites: the whole list, in order, at most four."""
    model_config = ConfigDict(extra="forbid")
    painting_ids: list[str] = Field(max_length=4)

    @field_validator("painting_ids")
    @classmethod
    def distinct(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("a painting can be a favourite once")
        return v


class OAuthAccountOut(BaseModel):
    """Output: a provider linked to the user. provider_user_id is not exposed."""
    model_config = ConfigDict(from_attributes=True)
    provider: OAuthProvider
    provider_email: EmailStr | None = None
    created_at: datetime


class UserOut(BaseModel):
    """Output (server -> client) for GET /me and PATCH /me. avatar_url is the uploaded
    picture when there is one, else the provider's."""
    model_config = ConfigDict(from_attributes=True)
    user_id: uuid.UUID
    email: EmailStr | None = None
    display_name: str | None = None
    avatar_url: str | None = None
    handle: str | None = None
    bio: str | None = None
    uploaded_picture: bool = False
    created_at: datetime
    last_login_at: datetime | None = None
    oauth_accounts: list[OAuthAccountOut] = []


# ------------------------------------------------------ member features


SeenHow = Literal["in-person", "online"]


class MemberPaintingState(BaseModel):
    """Output of GET/PUT /api/me/paintings/{id}: the member's own state for one painting."""
    model_config = ConfigDict(from_attributes=True)
    rating: float | None = None
    seen: bool = False
    seen_how: SeenHow | None = None
    seen_on: date | None = None
    watchlist: bool = False
    liked: bool = False


class MuseumSeenOut(BaseModel):
    """Output of GET /api/me/museums/{id}/seen: how many of the museum's paintings the
    member marked seen in person, out of all it holds in the catalogue."""
    seen_in_person: int
    total: int


class MemberPaintingStateUpdate(BaseModel):
    """Input of PUT: only the fields sent change. rating null clears it."""
    model_config = ConfigDict(extra="forbid")
    rating: float | None = None
    seen: bool | None = None
    seen_how: SeenHow | None = None
    seen_on: date | None = None
    watchlist: bool | None = None
    liked: bool | None = None

    @field_validator("rating")
    @classmethod
    def half_steps(cls, v: float | None) -> float | None:
        if v is not None and not (0.5 <= v <= 5 and (v * 2).is_integer()):
            raise ValueError("rating must be 0.5 to 5 in half steps")
        return v

    @field_validator("seen", "watchlist", "liked")
    @classmethod
    def not_null(cls, v: bool | None) -> bool | None:
        if v is None:
            raise ValueError("must be true or false")
        return v


class ReviewCreate(BaseModel):
    text: str = Field(min_length=1, max_length=5000)

    @field_validator("text")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("text must not be blank")
        return v


class ReviewOut(BaseModel):
    id: int
    painting_id: str
    author: str | None
    text: str
    # the author's rating and how they saw it, read from their current state
    rating: float | None = None
    seen_how: SeenHow | None = None
    mine: bool
    # None while the author has no handle yet
    author_handle: str | None = None
    created_at: datetime


class RatingsOut(BaseModel):
    """histogram[i] = number of ratings of (i + 1) / 2 stars."""
    histogram: list[int]
    seen_count: int
    list_count: int


class ListCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name must not be blank")
        return v


class ListOut(BaseModel):
    id: int
    name: str
    owner: str | None
    painting_ids: list[str]



# ------------------------------------------------------------- profiles


class ProfileCounts(BaseModel):
    seen: int
    liked: int
    rated: int
    reviews: int
    lists: int
    # only in the owner's own view
    watchlist: int | None = None
    viewed: int | None = None


class ProfileOut(BaseModel):
    handle: str
    display_name: str | None
    avatar_url: str | None
    bio: str | None
    created_at: datetime
    is_owner: bool
    favourites: list[PaintingOut]
    banner_painting_id: str | None
    counts: ProfileCounts
    # histogram[i] = ratings of (i + 1) / 2 stars
    histogram: list[int]
    in_person: int
    online: int


class ShelfItem(BaseModel):
    painting: PaintingOut
    rating: float | None = None
    seen_how: SeenHow | None = None
    seen_on: date | None = None
    liked: bool = False
    # Viewed shelf only
    view_count: int | None = None
    last_seen_at: datetime | None = None


class ProfileReviewOut(BaseModel):
    id: int
    painting: PaintingOut
    text: str
    rating: float | None
    seen_how: SeenHow | None
    created_at: datetime


class ProfileListOut(BaseModel):
    id: int
    name: str
    painting_count: int
    # the first four, as a cover
    paintings: list[PaintingOut]


class ActivityOut(BaseModel):
    id: int
    # like, seen, rate, review, list_add, or watchlist (the owner's view only)
    kind: str
    painting: PaintingOut
    # rate: the rating given; review: the author's current rating
    rating: float | None = None
    # seen: how the painting was seen, as the member's state says now
    seen_how: SeenHow | None = None
    list_name: str | None = None
    created_at: datetime

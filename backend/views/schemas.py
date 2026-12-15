""" for serializing and de-serializiong object.

so here, we receive json,and send json. we need to make sure these object serialize and deserialize with the correct types.

also it performs data validation with pydantic. """
import uuid
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, HttpUrl, PlainSerializer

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


class MuseumWithCount(MuseumOut):
    painting_count: int = 0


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


class UserUpdate(UserBase):
    """Input (client -> server) for PATCH /me. email is not editable: it comes from the provider."""


class OAuthAccountOut(BaseModel):
    """Output: a provider linked to the user. provider_user_id is not exposed."""
    model_config = ConfigDict(from_attributes=True)
    provider: OAuthProvider
    provider_email: EmailStr | None = None
    created_at: datetime


class UserOut(UserBase):
    """Output (server -> client) for GET /me. Built from ORM objects."""
    model_config = ConfigDict(from_attributes=True)
    user_id: uuid.UUID
    email: EmailStr | None = None
    created_at: datetime
    last_login_at: datetime | None = None
    oauth_accounts: list[OAuthAccountOut] = []

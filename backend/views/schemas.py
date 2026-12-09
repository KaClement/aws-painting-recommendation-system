""" for serializing and de-serializiong object.

so here, we receive json,and send json. we need to make sure these object serialize and deserialize with the correct types.

also it performs data validation with pydantic. """
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, HttpUrl, PlainSerializer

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
    museum_id: str | None = Field(default=None, examples=["Q160112"])
    link: HttpUrlStr | None = None
    subject: str | None = Field(default=None, examples=["war"])


class PaintingCreate(PaintingBase):
    """Input (client -> server). painting_id is the Wikidata QID."""
    painting_id: str = Field(examples=["Q1091086"])


class PaintingOut(PaintingBase):
    """Output (server -> client). Built from ORM objects."""
    model_config = ConfigDict(from_attributes=True)
    painting_id: str

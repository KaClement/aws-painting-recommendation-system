""" for serializing and de-serializiong object.

so here, we receive json,and send json. we need to make sure these object serialize and deserialize with the correct types.

also it performs data validation with pydantic. """
from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class PaintingBase(BaseModel):
    """Fields shared by input and output schemas."""
    name: str | None = None
    artist_id: int
    style: str | None = None
    size: str | None = None
    museum_id: int | None = None
    link: HttpUrl | None = None
    subject: str | None = Field(default=None, examples=["war"])


class PaintingCreate(PaintingBase):
    """Input (client -> server). painting_id comes from the CSV work_id."""
    painting_id: int


class PaintingOut(PaintingBase):
    """Output (server -> client). Built from ORM objects."""
    model_config = ConfigDict(from_attributes=True)
    painting_id: int

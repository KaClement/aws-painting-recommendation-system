from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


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
    museum_id: Mapped[str | None] = mapped_column(ForeignKey("museums.museum_id"))
    link: Mapped[str | None] = mapped_column(String())
    subject: Mapped[str | None] = mapped_column(String())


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

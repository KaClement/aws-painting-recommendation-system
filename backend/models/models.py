from datetime import datetime
from fastapi import FastAPI
from enum import StrEnum
from datetime import date, datetime
import sqlalchemy
from sqlalchemy import create_engine, Column, Integer, String, Float, ForeignKey, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Mapped, mapped_column, relationship

engine = create_engine("sqlite+pysqlite:///:memory:", echo=True)


with engine.connect() as conn:
    result = conn.execute(text("select 'hello world'"))
    print(result.all())


class Base(DeclarativeBase):
    pass



class Painting(Base):
    __tablename__ = "paintings"
    painting_id: Mapped[int | None] = mapped_column(primary_key=True)
    artist_id: Mapped[int | None] = mapped_column(ForeignKey("artists.artist_id"))
    style: Mapped[str | None] = mapped_column(String())
    size: Mapped[str | None] = mapped_column(String())
    museum_id: Mapped[int  | None] = mapped_column(ForeignKey("museums.museum_id"))
    link: Mapped[str | None] = mapped_column(String())
    subject: Mapped[str | None] = mapped_column(String())
    

class Artist(Base):
    __tablename__ = "artists"
    artist_id: Mapped[int | None] = mapped_column(primary_key=True)
    full_name: Mapped[str | None] = mapped_column(String())
    first_name: Mapped[str | None] = mapped_column(String())
    last_name: Mapped[str | None] = mapped_column(String())
    nationality: Mapped[str | None] = mapped_column(String())
    style: Mapped[str | None] = mapped_column(String())
    birth: Mapped[int | None] = mapped_column(Integer)
    death: Mapped[int | None] = mapped_column(Integer)
    
class Museum(Base):
    __tablename__ = "museums"
    museum_id: Mapped[int | None] = mapped_column(primary_key=True)
    name: Mapped[str | None] = mapped_column(String())
    address: Mapped[str | None] = mapped_column(String())
    city: Mapped[str | None] = mapped_column(String())


    


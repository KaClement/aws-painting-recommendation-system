from datetime import datetime
from fastapi import FastAPI
from enum import StrEnum
from datetime import date, datetime
import sqlalchemy
from sqlalchemy import create_engine, Column, Integer, String, Float, ForeignKey
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass



class Painting(Base):
    __tablename__ = "paintings"
    painting_id: Mapped[int] = mapped_column(primary_key=True)
    artist_id: Mapped[int] = mapped_column(ForeignKey("artists.artist_id"))
    width: Mapped[float] = mapped_column(Float())
    height: Mapped[float] = mapped_column(Float())
    museum_id: Mapped[int] = mapped_column(ForeignKey("museum.museum_id"))
    link: Mapped[str] = mapped_column(String())
    

#class Artist(Base):
   # __tablename__ = "artists"
    #artist_id = artist_id
     #   self.name = name
      #  self.dateOfBirth = dateOfBirth
       # self.paintings = paint



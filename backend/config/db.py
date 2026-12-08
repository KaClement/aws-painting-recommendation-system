import os, sqlalchemy
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy import create_engine
from collections.abc import Iterator
from pathlib import Path
from dotenv import load_dotenv

# .env lives at the repo root; a DATABASE_URL already set in the shell wins
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

engine = create_engine(os.environ["DATABASE_URL"])

SessionLocal = sessionmaker(engine, expire_on_commit=False)

def get_session()-> Iterator[Session]:
    with SessionLocal() as session:
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise

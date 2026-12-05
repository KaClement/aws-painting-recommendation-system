import os, sqlalchemy
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy import create_engine
from collections.abc import Iterator


engine = create_engine(os.getenv("DATABASE_URL","sqlite:///./app.db"))

SessionLocal = sessionmaker(engine, expire_on_commit=False)

def get_session()-> Iterator[Session]:
    with SessionLocal() as session:
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise

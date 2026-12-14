from typing import Annotated

from fastapi import Depends, FastAPI
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.repositories.painting_repository import PaintingRepository
from backend.views.schemas import PaintingOut
from backend.repositories.user_repository import UserRepository

app = FastAPI()

def get_painting_repository(session: Annotated[Session, Depends(get_session)],) -> PaintingRepository:
    return PaintingRepository(session)

def get_user_repository(session: Annotated[Session, Depends(get_session)],) -> UserRepository:
    return UserRepostiroy(session)





@app.get("/paintings/{name}", response_model=list[PaintingOut])
def get_painting_by_name(name:str, repo: Annotated[PaintingRepository, Depends(get_painting_repository)], limit: int =10):
    return repo.find_by_name(name)


@app.get("/paintings/{style}", response_model=list[PaintingOut])
def get_paintings_by_style(
    style: str,
    repo: Annotated[PaintingRepository, Depends(get_painting_repository)],
    limit: int = 10,
):
    return repo.find_by_style(style, limit)


@app.get("/artists", response_model=list[PaintingOut])
def get_paintings_by_artist_name(
    full_name : str,
    repo: Annotated[PaintingRepository, Depends(get_painting_repository)],
    limit: int = 10,
):
    return repo.find_by_artist(full_name,limit)

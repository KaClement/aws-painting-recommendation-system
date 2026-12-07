from typing import Annotated

from fastapi import Depends, FastAPI
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.repositories.painting_repository import PaintingRepository
from backend.views.schemas import PaintingOut


app = FastAPI()

def get_painting_repository(session: Annotated[Session, Depends(get_session)],) -> PaintingRepository:
    return PaintingRepository(session)


@app.get("/paintings", response_model=list[PaintingOut])
def get_paintings_by_style(
    style: str,
    repo: Annotated[PaintingRepository, Depends(get_painting_repository)],
    limit: int = 20,
):
    return repo.find_by_style(style, limit)


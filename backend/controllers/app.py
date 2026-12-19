from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.config.db import SessionLocal, engine, get_session
from backend.config.members import remove_stand_in_member
from backend.config.schema import ensure_schema
from backend.config.settings import IMAGES_DIR, PUBLIC_URL, SESSION_DAYS, session_secret
from backend.controllers import auth, member, profile
from backend.repositories.catalogue_repository import CatalogueRepository
from backend.repositories.painting_repository import PaintingRepository
from backend.repositories.profile_repository import ProfileRepository
from backend.repositories.user_repository import UserRepository
from backend.services.recommendation_service import RecommendationService
from backend.views.paintings import painting_out
from backend.views.schemas import (
    ArtistOut,
    ArtistWithCount,
    HealthOut,
    MapMuseum,
    MapPainting,
    MuseumOut,
    MuseumWithCount,
    PaintingOut,
    StatsOut,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # No Alembic: tables are created at startup; the loader upserts into them.
    ensure_schema(engine)
    with SessionLocal.begin() as session:
        remove_stand_in_member(session)
        ProfileRepository(session).backfill_handles()
    yield


app = FastAPI(lifespan=lifespan)
# Signed, not encrypted: the cookie holds the user id (and Authlib's state during sign-in).
app.add_middleware(
    SessionMiddleware,
    secret_key=session_secret(),
    session_cookie="videre_session",
    max_age=SESSION_DAYS * 24 * 3600,
    same_site="lax",
    https_only=PUBLIC_URL.startswith("https://"),
)
api = APIRouter(prefix="/api")

SessionDep = Annotated[Session, Depends(get_session)]


def get_painting_repository(session: SessionDep) -> PaintingRepository:
    return PaintingRepository(session)


def get_user_repository(session: SessionDep) -> UserRepository:
    return UserRepository(session)


def get_catalogue_repository(session: SessionDep) -> CatalogueRepository:
    return CatalogueRepository(session)


def get_recommendation_service(session: SessionDep) -> RecommendationService:
    return RecommendationService(session)


PaintingRepo = Annotated[PaintingRepository, Depends(get_painting_repository)]
CatalogueRepo = Annotated[CatalogueRepository, Depends(get_catalogue_repository)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@api.get("/paintings", response_model=list[PaintingOut])
def list_paintings(
    repo: PaintingRepo,
    q: str | None = None,
    style: str | None = None,
    subject: str | None = None,
    artist_id: str | None = None,
    museum_id: str | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
):
    rows = repo.search(q, style, subject, artist_id, museum_id, limit, offset)
    return [painting_out(p) for p in rows]


@api.get("/paintings/{painting_id}", response_model=PaintingOut)
def get_painting(painting_id: str, repo: PaintingRepo):
    painting = repo.get(painting_id)
    if painting is None:
        raise HTTPException(404, "Painting not found")
    return painting_out(painting)


@api.get("/paintings/{painting_id}/similar", response_model=list[PaintingOut])
def similar_paintings(
    painting_id: str,
    repo: PaintingRepo,
    recommender: Annotated[RecommendationService, Depends(get_recommendation_service)],
    limit: Annotated[int, Query(ge=1, le=50)] = 6,
):
    if repo.get(painting_id) is None:
        raise HTTPException(404, "Painting not found")
    return [painting_out(p) for p in repo.get_many(recommender.similar_paintings(painting_id, limit))]


@api.get("/artists", response_model=list[ArtistWithCount])
def list_artists(repo: CatalogueRepo, limit: Limit = 50, offset: Offset = 0):
    return [
        ArtistWithCount(**ArtistOut.model_validate(a).model_dump(), painting_count=n)
        for a, n in repo.list_artists(limit, offset)
    ]


@api.get("/artists/{artist_id}", response_model=ArtistWithCount)
def get_artist(artist_id: str, repo: CatalogueRepo):
    found = repo.get_artist(artist_id)
    if found is None:
        raise HTTPException(404, "Artist not found")
    artist, n = found
    return ArtistWithCount(**ArtistOut.model_validate(artist).model_dump(), painting_count=n)


@api.get("/artists/{artist_id}/paintings", response_model=list[PaintingOut])
def artist_paintings(
    artist_id: str, repo: PaintingRepo, catalogue: CatalogueRepo, limit: Limit = 50, offset: Offset = 0
):
    if catalogue.get_artist(artist_id) is None:
        raise HTTPException(404, "Artist not found")
    return [painting_out(p) for p in repo.search(artist_id=artist_id, limit=limit, offset=offset)]


@api.get("/museums", response_model=list[MuseumWithCount])
def list_museums(repo: CatalogueRepo, limit: Limit = 50, offset: Offset = 0):
    return [
        MuseumWithCount(**MuseumOut.model_validate(m).model_dump(), painting_count=n)
        for m, n in repo.list_museums(limit, offset)
    ]


@api.get("/museums/map", response_model=list[MapMuseum])
def museums_map(repo: CatalogueRepo):
    """Declared before /museums/{museum_id}, which would otherwise take "map" as an id."""
    return [
        MapMuseum(
            **MuseumOut.model_validate(m).model_dump(),
            painting_count=len(paintings),
            paintings=[
                MapPainting(
                    painting_id=p.painting_id,
                    name=p.name,
                    artist_id=p.artist_id,
                    artist_name=p.artist.full_name if p.artist else None,
                    year=p.year,
                    image_url=painting_out(p).image_url,
                )
                for p in paintings
            ],
        )
        for m, paintings in repo.map_museums()
    ]


@api.get("/museums/{museum_id}", response_model=MuseumWithCount)
def get_museum(museum_id: str, repo: CatalogueRepo):
    found = repo.get_museum(museum_id)
    if found is None:
        raise HTTPException(404, "Museum not found")
    museum, n = found
    return MuseumWithCount(**MuseumOut.model_validate(museum).model_dump(), painting_count=n)


@api.get("/museums/{museum_id}/paintings", response_model=list[PaintingOut])
def museum_paintings(
    museum_id: str, repo: PaintingRepo, catalogue: CatalogueRepo, limit: Limit = 50, offset: Offset = 0
):
    if catalogue.get_museum(museum_id) is None:
        raise HTTPException(404, "Museum not found")
    return [painting_out(p) for p in repo.search(museum_id=museum_id, limit=limit, offset=offset)]


@api.get("/stats", response_model=StatsOut)
def stats(repo: PaintingRepo):
    return repo.counts()


@api.get("/health", response_model=HealthOut)
def health(session: SessionDep):
    session.execute(text("SELECT 1"))
    return HealthOut(status="ok")


app.include_router(api)
app.include_router(auth.router)
app.include_router(member.router)
app.include_router(profile.router)

IMAGES_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/images", StaticFiles(directory=IMAGES_DIR), name="images")

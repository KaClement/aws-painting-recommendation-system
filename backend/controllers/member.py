"""Member features: the member's own state per painting, reviews, ratings and lists.
Every route that acts as a member takes CurrentMember and answers 401 when signed out."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.config.members import CurrentMember, OptionalMember
from backend.models.models import PaintingList, UserPaintingState
from backend.repositories.catalogue_repository import CatalogueRepository
from backend.repositories.member_repository import Conflict, Forbidden, MemberRepository, NotFound
from backend.repositories.painting_repository import PaintingRepository
from backend.views.schemas import (
    ListCreate,
    ListOut,
    MemberPaintingState,
    MemberPaintingStateUpdate,
    MuseumSeenOut,
    RatingsOut,
    ReviewCreate,
    ReviewOut,
)

router = APIRouter(prefix="/api")

SessionDep = Annotated[Session, Depends(get_session)]


def get_member_repository(session: SessionDep) -> MemberRepository:
    return MemberRepository(session)


MemberRepo = Annotated[MemberRepository, Depends(get_member_repository)]


def require_painting(painting_id: str, session: SessionDep) -> str:
    if PaintingRepository(session).get(painting_id) is None:
        raise HTTPException(404, "Painting not found")
    return painting_id


PaintingId = Annotated[str, Depends(require_painting)]


def state_out(row: UserPaintingState | None) -> MemberPaintingState:
    if row is None:
        return MemberPaintingState()
    return MemberPaintingState(
        rating=row.rating, seen=row.seen, seen_how=row.seen_how, seen_on=row.seen_on,
        watchlist=row.watchlist, liked=row.reaction == 1,
    )


def list_out(row: PaintingList) -> ListOut:
    return ListOut(
        id=row.id, name=row.name, owner=row.user.display_name,
        painting_ids=[i.painting_id for i in row.items],
    )


@router.get("/me/paintings/{painting_id}", response_model=MemberPaintingState)
def get_my_state(painting_id: PaintingId, me: CurrentMember, repo: MemberRepo):
    return state_out(repo.get_state(me, painting_id))


@router.put("/me/paintings/{painting_id}", response_model=MemberPaintingState)
def update_my_state(painting_id: PaintingId, body: MemberPaintingStateUpdate, me: CurrentMember, repo: MemberRepo):
    try:
        return state_out(repo.update_state(me, painting_id, body.model_dump(exclude_unset=True)))
    except Conflict as e:
        raise HTTPException(409, str(e))


@router.get("/me/museums/{museum_id}/seen", response_model=MuseumSeenOut)
def my_museum_seen(museum_id: str, me: CurrentMember, repo: MemberRepo, session: SessionDep):
    if CatalogueRepository(session).get_museum(museum_id) is None:
        raise HTTPException(404, "Museum not found")
    seen, total = repo.museum_seen_in_person(me, museum_id)
    return MuseumSeenOut(seen_in_person=seen, total=total)


@router.get("/paintings/{painting_id}/reviews", response_model=list[ReviewOut])
def list_reviews(painting_id: PaintingId, me: OptionalMember, repo: MemberRepo):
    return repo.list_reviews(me, painting_id)


@router.post("/paintings/{painting_id}/reviews", response_model=ReviewOut, status_code=201)
def post_review(painting_id: PaintingId, body: ReviewCreate, me: CurrentMember, repo: MemberRepo):
    review = repo.post_review(me, painting_id, body.text)
    return next(r for r in repo.list_reviews(me, painting_id) if r["id"] == review.id)


@router.delete("/reviews/{review_id}", status_code=204)
def delete_review(review_id: int, me: CurrentMember, repo: MemberRepo):
    try:
        repo.delete_review(me, review_id)
    except NotFound:
        raise HTTPException(404, "Review not found")
    except Forbidden:
        raise HTTPException(403, "Not your review")
    return Response(status_code=204)


@router.get("/paintings/{painting_id}/ratings", response_model=RatingsOut)
def painting_ratings(painting_id: PaintingId, repo: MemberRepo):
    return repo.ratings(painting_id)


@router.get("/me/lists", response_model=list[ListOut])
def my_lists(me: CurrentMember, repo: MemberRepo):
    return [list_out(r) for r in repo.my_lists(me)]


@router.post("/me/lists", response_model=ListOut, status_code=201)
def create_list(body: ListCreate, me: CurrentMember, repo: MemberRepo):
    try:
        return list_out(repo.create_list(me, body.name))
    except Conflict as e:
        raise HTTPException(409, str(e))


@router.put("/me/lists/{list_id}/paintings/{painting_id}", response_model=ListOut)
def add_to_list(list_id: int, painting_id: PaintingId, me: CurrentMember, repo: MemberRepo):
    try:
        return list_out(repo.add_to_list(me, list_id, painting_id))
    except NotFound:
        raise HTTPException(404, "List not found")


@router.delete("/me/lists/{list_id}/paintings/{painting_id}", response_model=ListOut)
def remove_from_list(list_id: int, painting_id: PaintingId, me: CurrentMember, repo: MemberRepo):
    try:
        return list_out(repo.remove_from_list(me, list_id, painting_id))
    except NotFound:
        raise HTTPException(404, "List not found")


@router.get("/paintings/{painting_id}/lists", response_model=list[ListOut])
def lists_with_painting(painting_id: PaintingId, repo: MemberRepo):
    return [list_out(r) for r in repo.lists_with_painting(painting_id)]

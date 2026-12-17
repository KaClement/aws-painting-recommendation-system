"""Member profiles: editing your own, and the public reads at /members/{handle}.

The watchlist and the viewed shelf answer 404 to anyone but their owner, so a visitor
cannot tell whether a member has them."""
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from backend.config.db import get_session
from backend.config.members import CurrentMember, OptionalMember
from backend.config.settings import IMAGES_DIR
from backend.models.models import Painting, User
from backend.repositories.member_repository import Conflict, MemberRepository
from backend.repositories.painting_repository import PaintingRepository
from backend.repositories.profile_repository import ProfileRepository
from backend.views.schemas import (
    ActivityOut,
    FavouritesUpdate,
    PaintingOut,
    ProfileListOut,
    ProfileOut,
    ProfileReviewOut,
    ShelfItem,
    UserOut,
    UserUpdate,
)

router = APIRouter(prefix="/api")

SessionDep = Annotated[Session, Depends(get_session)]

MEMBER_PICTURES = "members"
PICTURE_MAX_BYTES = 2 * 1024 * 1024
# What an uploaded file must start with. The type is read from the bytes, never from the
# client's filename or content type, and SVG (which can carry script) is not accepted.
PICTURE_TYPES = ((b"\x89PNG\r\n\x1a\n", "png"), (b"\xff\xd8\xff", "jpg"))


def picture_extension(data: bytes) -> str | None:
    for magic, ext in PICTURE_TYPES:
        if data.startswith(magic):
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def painting_view(painting: Painting) -> PaintingOut:
    out = PaintingOut.model_validate(painting)
    if (IMAGES_DIR / f"{painting.painting_id}.jpg").is_file():
        out.image_url = f"/images/{painting.painting_id}.jpg"
    return out


def picture_of(user: User) -> str | None:
    return user.picture_url or user.avatar_url


def user_out(user: User) -> UserOut:
    return UserOut(
        user_id=user.user_id, email=user.email, display_name=user.display_name, avatar_url=picture_of(user),
        handle=user.handle, bio=user.bio, location=user.location, website=user.website,
        uploaded_picture=user.picture_url is not None, created_at=user.created_at,
    )


def get_profile_repository(session: SessionDep) -> ProfileRepository:
    return ProfileRepository(session)


ProfileRepo = Annotated[ProfileRepository, Depends(get_profile_repository)]


def require_painting(painting_id: str, session: SessionDep) -> str:
    if PaintingRepository(session).get(painting_id) is None:
        raise HTTPException(404, "Painting not found")
    return painting_id


# ----------------------------------------------------------- the member's own


@router.get("/me", response_model=UserOut)
def me(member: CurrentMember):
    return user_out(member)


@router.patch("/me", response_model=UserOut)
def update_me(body: UserUpdate, member: CurrentMember, repo: ProfileRepo):
    try:
        return user_out(repo.update_profile(member, body.model_dump(exclude_unset=True)))
    except Conflict as e:
        raise HTTPException(409, str(e))


@router.put("/me/favourites", response_model=list[PaintingOut])
def set_favourites(body: FavouritesUpdate, member: CurrentMember, repo: ProfileRepo, session: SessionDep):
    for painting_id in body.painting_ids:
        require_painting(painting_id, session)
    try:
        repo.set_favourites(member, body.painting_ids)
    except Conflict as e:
        raise HTTPException(409, str(e))
    return [painting_view(p) for p in repo.favourites(member)]


@router.post("/me/picture", response_model=UserOut)
async def upload_picture(file: UploadFile, member: CurrentMember, session: SessionDep):
    data = await file.read(PICTURE_MAX_BYTES + 1)
    if len(data) > PICTURE_MAX_BYTES:
        raise HTTPException(413, "The picture must be 2 MB or smaller")
    ext = picture_extension(data)
    if ext is None:
        raise HTTPException(415, "The picture must be a PNG, JPEG or WebP image")
    folder = IMAGES_DIR / MEMBER_PICTURES
    folder.mkdir(parents=True, exist_ok=True)
    # A new name per upload, so browsers and the nav never show the previous picture from cache.
    name = f"{member.user_id}-{secrets.token_hex(4)}.{ext}"
    (folder / name).write_bytes(data)
    _remove_picture_file(member)
    member.picture_url = f"/images/{MEMBER_PICTURES}/{name}"
    session.flush()
    return user_out(member)


@router.delete("/me/picture", response_model=UserOut)
def remove_picture(member: CurrentMember, session: SessionDep):
    _remove_picture_file(member)
    member.picture_url = None
    session.flush()
    return user_out(member)


def _remove_picture_file(member: User) -> None:
    if member.picture_url:
        (IMAGES_DIR / MEMBER_PICTURES / member.picture_url.rsplit("/", 1)[-1]).unlink(missing_ok=True)


@router.post("/me/paintings/{painting_id}/views", status_code=204)
def record_view(painting_id: Annotated[str, Depends(require_painting)], member: CurrentMember, session: SessionDep):
    MemberRepository(session).record_view(member, painting_id)
    return Response(status_code=204)


# ------------------------------------------------------------ public reads


def _member(handle: str, repo: ProfileRepository) -> User:
    user = repo.by_handle(handle)
    if user is None:
        raise HTTPException(404, "Member not found")
    return user


def _owner(user: User, viewer: User | None) -> bool:
    return viewer is not None and viewer.user_id == user.user_id


@router.get("/members/{handle}", response_model=ProfileOut)
def get_profile(handle: str, viewer: OptionalMember, repo: ProfileRepo):
    user = _member(handle, repo)
    owner = _owner(user, viewer)
    return ProfileOut(
        handle=user.handle, display_name=user.display_name, avatar_url=picture_of(user), bio=user.bio,
        location=user.location, website=user.website, created_at=user.created_at, is_owner=owner,
        favourites=[painting_view(p) for p in repo.favourites(user)],
        banner_painting_id=user.banner_painting_id, **repo.profile(user, owner),
    )


def _shelf(repo: ProfileRepository, user: User, kind: str) -> list[ShelfItem]:
    return [
        ShelfItem(
            painting=painting_view(p), rating=s.rating, seen_how=s.seen_how, seen_on=s.seen_on, liked=s.reaction == 1,
            view_count=s.view_count if kind == "viewed" else None,
            last_seen_at=s.last_seen_at if kind == "viewed" else None,
        )
        for p, s in repo.shelf(user, kind)
    ]


@router.get("/members/{handle}/shelves/{kind}", response_model=list[ShelfItem])
def get_shelf(handle: str, kind: str, viewer: OptionalMember, repo: ProfileRepo):
    user = _member(handle, repo)
    if kind in ("watchlist", "viewed"):
        if not _owner(user, viewer):
            raise HTTPException(404, "Not found")
    elif kind not in ("seen", "liked", "rated"):
        raise HTTPException(404, "Not found")
    return _shelf(repo, user, kind)


@router.get("/members/{handle}/reviews", response_model=list[ProfileReviewOut])
def get_reviews(handle: str, repo: ProfileRepo):
    user = _member(handle, repo)
    return [
        ProfileReviewOut(
            id=r.id, painting=painting_view(p), text=r.text, created_at=r.created_at,
            rating=s.rating if s else None, seen_how=s.seen_how if s else None,
        )
        for r, p, s in repo.reviews(user)
    ]


@router.get("/members/{handle}/lists", response_model=list[ProfileListOut])
def get_lists(handle: str, repo: ProfileRepo, session: SessionDep):
    user = _member(handle, repo)
    paintings = PaintingRepository(session)
    return [
        ProfileListOut(
            id=lst.id, name=lst.name, painting_count=len(lst.items),
            paintings=[painting_view(p) for p in paintings.get_many([i.painting_id for i in lst.items][:4])],
        )
        for lst in repo.lists(user)
    ]


@router.get("/members/{handle}/activity", response_model=list[ActivityOut])
def get_activity(
    handle: str, viewer: OptionalMember, repo: ProfileRepo,
    limit: Annotated[int, Query(ge=1, le=100)] = 50, offset: Annotated[int, Query(ge=0)] = 0,
):
    user = _member(handle, repo)
    return [
        ActivityOut(
            id=e.id, kind=e.event_type.value, painting=painting_view(p), rating=e.rating,
            list_name=list_name, created_at=e.created_at,
        )
        for e, p, list_name in repo.activity(user, _owner(user, viewer), limit, offset)
    ]

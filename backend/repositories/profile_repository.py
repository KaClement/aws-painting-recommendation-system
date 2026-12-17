"""Profiles: the editable fields, favourites, and the public reads (counts, shelves, activity).

A member's seen, liked, rated, reviews and lists are public. Watchlist and viewed (pages
opened) belong to the owner: the repository answers them only for the owner, and the
controller turns a refusal into a 404 so a visitor cannot tell the shelf exists.

No commit here: the get_session dependency commits at the end of the request."""
import re
import unicodedata
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from backend.models.models import (
    InteractionType,
    Painting,
    PaintingList,
    Review,
    User,
    UserFavourite,
    UserPaintingInteraction,
    UserPaintingState,
)
from backend.repositories.member_repository import Conflict, MemberRepository

HANDLE_MAX = 30
# Events a profile shows. Undo events (unlike, unseen, unreview, list_remove, unwatchlist)
# are left out, and so are dislikes, link clicks, shares and views.
PUBLIC_KINDS = (
    InteractionType.LIKE, InteractionType.SEEN, InteractionType.RATE,
    InteractionType.REVIEW, InteractionType.LIST_ADD,
)


class HandleTaken(Conflict):
    pass


def handle_from_name(name: str | None) -> str:
    """A name's handle candidate: lowercase ASCII letters, digits, - and _, 3 to 30 characters."""
    folded = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9_]+", "-", folded).strip("-_")[:HANDLE_MAX].strip("-_")
    return slug if len(slug) >= 3 else (slug + "member")[:HANDLE_MAX] if slug else "member"


class ProfileRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    # ---------------------------------------------------------- handles

    def free_handle(self, name: str | None) -> str:
        """The first of base, base-2, base-3 ... that no member has."""
        base = handle_from_name(name)
        candidate, n = base, 1
        while self.session.scalar(select(User.user_id).where(User.handle == candidate)) is not None:
            n += 1
            suffix = f"-{n}"
            candidate = base[: HANDLE_MAX - len(suffix)].rstrip("-_") + suffix
        return candidate

    def backfill_handles(self) -> None:
        """Members who signed up before profiles existed get a handle at startup."""
        for user in self.session.scalars(select(User).where(User.handle.is_(None)).order_by(User.created_at)):
            user.handle = self.free_handle(user.display_name)
            self.session.flush()

    def by_handle(self, handle: str) -> User | None:
        return self.session.scalars(select(User).where(User.handle == handle.lower())).one_or_none()

    # ------------------------------------------------------------- edit

    def update_profile(self, user: User, patch: dict) -> User:
        """`patch` holds only the fields the client sent."""
        if "banner_painting_id" in patch and patch["banner_painting_id"] is not None:
            if patch["banner_painting_id"] not in self.favourite_ids(user):
                raise Conflict("The banner must be one of your favourites")
        for field, value in patch.items():
            setattr(user, field, value)
        try:
            with self.session.begin_nested():
                self.session.flush()
        except IntegrityError:
            raise HandleTaken("That handle is taken") from None
        return user

    def favourite_ids(self, user: User) -> list[str]:
        stmt = (
            select(UserFavourite.painting_id)
            .where(UserFavourite.user_id == user.user_id)
            .order_by(UserFavourite.position)
        )
        return list(self.session.scalars(stmt))

    def set_favourites(self, user: User, painting_ids: list[str]) -> None:
        seen = set(
            self.session.scalars(
                select(UserPaintingState.painting_id).where(
                    UserPaintingState.user_id == user.user_id,
                    UserPaintingState.seen,
                    UserPaintingState.painting_id.in_(painting_ids),
                )
            )
        )
        unseen = [p for p in painting_ids if p not in seen]
        if unseen:
            raise Conflict("Favourites must be paintings you have seen")
        self.session.query(UserFavourite).filter(UserFavourite.user_id == user.user_id).delete()
        self.session.flush()
        for position, painting_id in enumerate(painting_ids, start=1):
            self.session.add(UserFavourite(user_id=user.user_id, position=position, painting_id=painting_id))
        if user.banner_painting_id not in painting_ids:
            user.banner_painting_id = None
        self.session.flush()

    # ------------------------------------------------------------ reads

    def _state_count(self, user: User, *where) -> int:
        stmt = select(func.count()).select_from(UserPaintingState).where(UserPaintingState.user_id == user.user_id, *where)
        return self.session.scalar(stmt) or 0

    def profile(self, user: User, owner: bool) -> dict:
        S = UserPaintingState
        histogram = [0] * 10
        rated = select(S.rating, func.count()).where(S.user_id == user.user_id, S.rating.is_not(None)).group_by(S.rating)
        for rating, n in self.session.execute(rated):
            histogram[round(rating * 2) - 1] = n
        split = dict(
            self.session.execute(
                select(S.seen_how, func.count()).where(S.user_id == user.user_id, S.seen, S.seen_how.is_not(None)).group_by(S.seen_how)
            ).all()
        )
        counts = {
            "seen": self._state_count(user, S.seen),
            "liked": self._state_count(user, S.reaction == 1),
            "rated": sum(histogram),
            "reviews": self.session.scalar(select(func.count()).select_from(Review).where(Review.user_id == user.user_id)) or 0,
            "lists": self.session.scalar(select(func.count()).select_from(PaintingList).where(PaintingList.user_id == user.user_id)) or 0,
        }
        if owner:
            counts["watchlist"] = self._state_count(user, S.watchlist)
            counts["viewed"] = self._state_count(user, S.view_count > 0)
        return {
            "counts": counts, "histogram": histogram,
            "in_person": split.get("in-person", 0), "online": split.get("online", 0),
        }

    def favourites(self, user: User) -> list[Painting]:
        stmt = (
            select(Painting)
            .join(UserFavourite, UserFavourite.painting_id == Painting.painting_id)
            .where(UserFavourite.user_id == user.user_id)
            .order_by(UserFavourite.position)
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        return list(self.session.scalars(stmt).unique())

    def shelf(self, user: User, kind: str) -> list[tuple[Painting, UserPaintingState]]:
        S = UserPaintingState
        where, order = {
            "seen": (S.seen, (S.seen_on.desc().nulls_last(), Painting.name)),
            "liked": (S.reaction == 1, (Painting.name,)),
            "rated": (S.rating.is_not(None), (S.rating.desc(), Painting.name)),
            "watchlist": (S.watchlist, (Painting.name,)),
            "viewed": (S.view_count > 0, (S.last_seen_at.desc().nulls_last(), Painting.name)),
        }[kind]
        stmt = (
            select(Painting, S)
            .join(S, S.painting_id == Painting.painting_id)
            .where(S.user_id == user.user_id, where)
            .order_by(*order, Painting.painting_id)
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        return [(p, s) for p, s in self.session.execute(stmt).unique()]

    def reviews(self, user: User) -> list[tuple[Review, Painting, UserPaintingState | None]]:
        S = UserPaintingState
        stmt = (
            select(Review, Painting, S)
            .join(Painting, Painting.painting_id == Review.painting_id)
            .outerjoin(S, and_(S.user_id == Review.user_id, S.painting_id == Review.painting_id))
            .where(Review.user_id == user.user_id)
            .order_by(Review.created_at.desc(), Review.id.desc())
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        return [tuple(row) for row in self.session.execute(stmt).unique()]

    def lists(self, user: User) -> list[PaintingList]:
        stmt = (
            select(PaintingList)
            .where(PaintingList.user_id == user.user_id)
            .order_by(PaintingList.created_at, PaintingList.id)
            .options(selectinload(PaintingList.items))
        )
        return list(self.session.scalars(stmt))

    def activity(self, user: User, owner: bool, limit: int, offset: int) -> list[tuple[UserPaintingInteraction, Painting, str | None]]:
        """Newest first. A repeat of the same event on the same painting (and list) on the
        same day collapses into its latest one, before the page is cut."""
        E = UserPaintingInteraction
        kinds = PUBLIC_KINDS + ((InteractionType.WATCHLIST,) if owner else ())
        day = func.date_trunc("day", E.created_at.op("AT TIME ZONE")(text("'UTC'")))
        rank = func.row_number().over(
            partition_by=(E.painting_id, E.event_type, func.coalesce(E.list_id, 0), day),
            order_by=(E.created_at.desc(), E.id.desc()),
        )
        ranked = (
            select(E.id.label("id"), rank.label("rank"))
            .where(
                E.user_id == user.user_id,
                E.event_type.in_(kinds),
                # a cleared rating is an undo
                or_(E.event_type != InteractionType.RATE, E.rating.is_not(None)),
            )
            .subquery()
        )
        stmt = (
            select(E, Painting, PaintingList.name)
            .join(ranked, and_(ranked.c.id == E.id, ranked.c.rank == 1))
            .join(Painting, Painting.painting_id == E.painting_id)
            .outerjoin(PaintingList, PaintingList.id == E.list_id)
            .order_by(E.created_at.desc(), E.id.desc())
            .limit(limit)
            .offset(offset)
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        return [tuple(row) for row in self.session.execute(stmt).unique()]

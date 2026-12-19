"""Everything a member does to paintings: state, reviews, lists. Each change appends
an event to user_painting_interactions, which is what the recommender reads.

No commit here: the get_session dependency commits at the end of the request, so a
change and its events are saved together or not at all."""
from datetime import UTC, date, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from backend.models.models import (
    InteractionType,
    ListItem,
    Painting,
    PaintingList,
    Review,
    User,
    UserFavourite,
    UserPaintingInteraction,
    UserPaintingState,
)


class NotFound(Exception):
    pass


class Forbidden(Exception):
    pass


class Conflict(Exception):
    pass


def rating_histogram(rows) -> list[int]:
    """(rating, count) rows -> counts of 0.5, 1 ... 5 stars."""
    histogram = [0] * 10
    for rating, n in rows:
        histogram[round(rating * 2) - 1] = n
    return histogram


class MemberRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def _event(self, user: User, painting_id: str, kind: InteractionType, **extra) -> None:
        self.session.add(
            UserPaintingInteraction(user_id=user.user_id, painting_id=painting_id, event_type=kind, **extra)
        )

    # ------------------------------------------------------------ state

    def museum_seen_in_person(self, user: User, museum_id: str) -> tuple[int, int]:
        """(paintings of the museum the member saw in person, paintings the museum has)."""
        total = self.session.scalar(select(func.count()).select_from(Painting).where(Painting.museum_id == museum_id))
        seen = self.session.scalar(
            select(func.count())
            .select_from(UserPaintingState)
            .join(Painting, Painting.painting_id == UserPaintingState.painting_id)
            .where(
                UserPaintingState.user_id == user.user_id,
                UserPaintingState.seen.is_(True),
                UserPaintingState.seen_how == "in-person",
                Painting.museum_id == museum_id,
            )
        )
        return seen, total

    def get_state(self, user: User, painting_id: str) -> UserPaintingState | None:
        return self.session.get(UserPaintingState, (user.user_id, painting_id))

    def update_state(self, user: User, painting_id: str, patch: dict) -> UserPaintingState:
        """`patch` holds only the fields the client sent."""
        row = self.get_state(user, painting_id)
        if row is None:
            row = UserPaintingState(
                user_id=user.user_id, painting_id=painting_id,
                reaction=0, seen=False, watchlist=False, view_count=0, total_dwell_ms=0,
            )
            self.session.add(row)

        def event(kind: InteractionType, **extra) -> None:
            self._event(user, painting_id, kind, **extra)

        if "rating" in patch and patch["rating"] != row.rating:
            row.rating = patch["rating"]
            event(InteractionType.RATE, rating=row.rating)

        if "liked" in patch:
            if patch["liked"] and row.reaction != 1:
                row.reaction = 1
                event(InteractionType.LIKE)
            elif not patch["liked"] and row.reaction == 1:
                row.reaction = 0
                event(InteractionType.UNLIKE)

        became_seen = False
        if "seen" in patch:
            if patch["seen"] and not row.seen:
                became_seen = True
                row.seen = True
                row.seen_on = patch.get("seen_on") or date.today()
                event(InteractionType.SEEN)
                # Seeing a painting takes it off the watchlist.
                if row.watchlist:
                    row.watchlist = False
                    event(InteractionType.UNWATCHLIST)
            elif not patch["seen"] and row.seen:
                row.seen, row.seen_how, row.seen_on = False, None, None
                event(InteractionType.UNSEEN)
                self._drop_favourite(user, painting_id)

        if (patch.get("seen_how") is not None or patch.get("seen_on") is not None) and not row.seen:
            raise Conflict("seen_how and seen_on need the painting to be marked seen")
        before = (row.seen_how, row.seen_on)
        if "seen_how" in patch:
            row.seen_how = patch["seen_how"]
        if patch.get("seen_on") is not None:
            row.seen_on = patch["seen_on"]
        if (row.seen_how, row.seen_on) != before and not became_seen:
            event(InteractionType.SEEN)

        if "watchlist" in patch and patch["watchlist"] != row.watchlist:
            row.watchlist = patch["watchlist"]
            event(InteractionType.WATCHLIST if row.watchlist else InteractionType.UNWATCHLIST)

        self.session.flush()
        return row

    def record_view(self, user: User, painting_id: str) -> None:
        """One call is one page open: a VIEW event, view_count + 1 and last_seen_at."""
        row = self.get_state(user, painting_id)
        if row is None:
            row = UserPaintingState(
                user_id=user.user_id, painting_id=painting_id,
                reaction=0, seen=False, watchlist=False, view_count=0, total_dwell_ms=0,
            )
            self.session.add(row)
        row.view_count += 1
        row.last_seen_at = datetime.now(UTC)
        self._event(user, painting_id, InteractionType.VIEW)
        self.session.flush()

    def _drop_favourite(self, user: User, painting_id: str) -> None:
        """Favourites are paintings the member has seen: a painting no longer seen leaves them,
        and stops being the banner."""
        self.session.execute(
            delete(UserFavourite).where(UserFavourite.user_id == user.user_id, UserFavourite.painting_id == painting_id)
        )
        if user.banner_painting_id == painting_id:
            user.banner_painting_id = None

    # ---------------------------------------------------------- reviews

    def post_review(self, user: User, painting_id: str, text: str) -> Review:
        review = self.session.scalars(
            select(Review).where(Review.user_id == user.user_id, Review.painting_id == painting_id)
        ).one_or_none()
        if review is None:
            review = Review(user_id=user.user_id, painting_id=painting_id, text=text)
            self.session.add(review)
        else:
            review.text = text
        # Writing a review means you've seen it.
        state = self.get_state(user, painting_id)
        if state is None or not state.seen:
            self.update_state(user, painting_id, {"seen": True})
        self._event(user, painting_id, InteractionType.REVIEW)
        self.session.flush()
        return review

    def delete_review(self, user: User, review_id: int) -> None:
        review = self.session.get(Review, review_id)
        if review is None:
            raise NotFound
        if review.user_id != user.user_id:
            raise Forbidden
        self._event(user, review.painting_id, InteractionType.UNREVIEW)
        self.session.delete(review)

    def list_reviews(self, user: User | None, painting_id: str) -> list[dict]:
        stmt = (
            select(Review, User.display_name, User.handle, UserPaintingState.rating, UserPaintingState.seen_how)
            .join(User, User.user_id == Review.user_id)
            .outerjoin(
                UserPaintingState,
                (UserPaintingState.user_id == Review.user_id)
                & (UserPaintingState.painting_id == Review.painting_id),
            )
            .where(Review.painting_id == painting_id)
            .order_by(Review.created_at.desc(), Review.id.desc())
        )
        return [
            {
                "id": r.id, "painting_id": r.painting_id, "author": author, "author_handle": handle, "text": r.text,
                "rating": rating, "seen_how": seen_how, "mine": user is not None and r.user_id == user.user_id,
                "created_at": r.created_at,
            }
            for r, author, handle, rating, seen_how in self.session.execute(stmt)
        ]

    # ---------------------------------------------------------- ratings

    def ratings(self, painting_id: str) -> dict:
        stmt = (
            select(UserPaintingState.rating, func.count())
            .where(UserPaintingState.painting_id == painting_id, UserPaintingState.rating.is_not(None))
            .group_by(UserPaintingState.rating)
        )
        histogram = rating_histogram(self.session.execute(stmt))
        seen = self.session.scalar(
            select(func.count()).where(UserPaintingState.painting_id == painting_id, UserPaintingState.seen)
        )
        in_lists = self.session.scalar(
            select(func.count()).select_from(ListItem).where(ListItem.painting_id == painting_id)
        )
        return {"histogram": histogram, "seen_count": seen or 0, "list_count": in_lists or 0}

    # ------------------------------------------------------------ lists

    def _lists(self, *where) -> list[PaintingList]:
        stmt = (
            select(PaintingList)
            .options(selectinload(PaintingList.items), selectinload(PaintingList.user))
            .where(*where)
            .order_by(PaintingList.created_at, PaintingList.id)
        )
        return list(self.session.scalars(stmt))

    def my_lists(self, user: User) -> list[PaintingList]:
        return self._lists(PaintingList.user_id == user.user_id)

    def lists_with_painting(self, painting_id: str) -> list[PaintingList]:
        has = select(ListItem.list_id).where(ListItem.painting_id == painting_id)
        return self._lists(PaintingList.id.in_(has))

    def create_list(self, user: User, name: str) -> PaintingList:
        taken = self.session.scalar(
            select(PaintingList.id).where(PaintingList.user_id == user.user_id, PaintingList.name == name)
        )
        if taken is not None:
            raise Conflict("You already have a list with this name")
        created = PaintingList(user_id=user.user_id, name=name)
        self.session.add(created)
        self.session.flush()
        self.session.refresh(created, ["items", "user"])
        return created

    def _own_list(self, user: User, list_id: int) -> PaintingList:
        found = self._lists(PaintingList.id == list_id, PaintingList.user_id == user.user_id)
        if not found:
            raise NotFound
        return found[0]

    def add_to_list(self, user: User, list_id: int, painting_id: str) -> PaintingList:
        target = self._own_list(user, list_id)
        if all(i.painting_id != painting_id for i in target.items):
            target.items.append(ListItem(list_id=list_id, painting_id=painting_id))
            self._event(user, painting_id, InteractionType.LIST_ADD, list_id=list_id)
            self.session.flush()
        return target

    def remove_from_list(self, user: User, list_id: int, painting_id: str) -> PaintingList:
        target = self._own_list(user, list_id)
        for item in target.items:
            if item.painting_id == painting_id:
                target.items.remove(item)
                self._event(user, painting_id, InteractionType.LIST_REMOVE, list_id=list_id)
                self.session.flush()
                break
        return target

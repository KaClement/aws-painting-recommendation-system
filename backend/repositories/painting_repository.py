from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from backend.models.models import Artist, Museum, Painting


class PaintingRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def search(
        self,
        q: str | None = None,
        style: str | None = None,
        subject: str | None = None,
        artist_id: str | None = None,
        museum_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Painting]:
        """All filters are optional and combine with AND.
        style and subject are stored as comma-separated Wikidata labels, so they
        match case-insensitively as substrings; q matches painting or artist name."""
        stmt = (
            select(Painting)
            .outerjoin(Painting.artist)
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        if q:
            stmt = stmt.where(
                or_(Painting.name.icontains(q, autoescape=True), Artist.full_name.icontains(q, autoescape=True))
            )
        if style:
            stmt = stmt.where(Painting.style.icontains(style, autoescape=True))
        if subject:
            stmt = stmt.where(Painting.subject.icontains(subject, autoescape=True))
        if artist_id:
            stmt = stmt.where(Painting.artist_id == artist_id)
        if museum_id:
            stmt = stmt.where(Painting.museum_id == museum_id)
        stmt = stmt.order_by(Painting.name, Painting.painting_id).limit(limit).offset(offset)
        return list(self.session.scalars(stmt).unique())

    def get(self, painting_id: str) -> Painting | None:
        stmt = (
            select(Painting)
            .where(Painting.painting_id == painting_id)
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        return self.session.scalars(stmt).unique().one_or_none()

    def get_many(self, painting_ids: list[str]) -> list[Painting]:
        """One query; keeps the order of `painting_ids` and drops unknown ones."""
        if not painting_ids:
            return []
        stmt = (
            select(Painting)
            .where(Painting.painting_id.in_(painting_ids))
            .options(joinedload(Painting.artist), joinedload(Painting.museum))
        )
        by_id = {p.painting_id: p for p in self.session.scalars(stmt).unique()}
        return [by_id[i] for i in dict.fromkeys(painting_ids) if i in by_id]

    def counts(self) -> dict[str, int]:
        count = lambda col: self.session.scalar(select(func.count()).select_from(col)) or 0
        return {
            "paintings": count(Painting),
            "artists": count(Artist),
            "museums": count(Museum),
        }

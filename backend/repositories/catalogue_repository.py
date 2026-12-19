from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.models.models import Artist, Museum, Painting


class CatalogueRepository:
    """Artists and museums, each with the number of paintings joined to it."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def _with_counts(self, model, id_col, fk_col):
        return (
            select(model, func.count(Painting.painting_id))
            .outerjoin(Painting, fk_col == id_col)
            .group_by(model.__table__)
        )

    def list_artists(self, limit: int, offset: int) -> list[tuple[Artist, int]]:
        stmt = self._with_counts(Artist, Artist.artist_id, Painting.artist_id)
        stmt = stmt.order_by(Artist.full_name, Artist.artist_id).limit(limit).offset(offset)
        return [(a, n) for a, n in self.session.execute(stmt)]

    def get_artist(self, artist_id: str) -> tuple[Artist, int] | None:
        stmt = self._with_counts(Artist, Artist.artist_id, Painting.artist_id).where(
            Artist.artist_id == artist_id
        )
        row = self.session.execute(stmt).one_or_none()
        return (row[0], row[1]) if row else None

    def list_museums(self, limit: int, offset: int) -> list[tuple[Museum, int]]:
        stmt = self._with_counts(Museum, Museum.museum_id, Painting.museum_id)
        stmt = stmt.order_by(Museum.name, Museum.museum_id).limit(limit).offset(offset)
        return [(m, n) for m, n in self.session.execute(stmt)]

    def map_museums(self) -> list[tuple[Museum, list[Painting]]]:
        """Every museum with coordinates, with its paintings (by year, then name)."""
        museums = self.session.scalars(
            select(Museum).where(Museum.lat.is_not(None), Museum.lon.is_not(None)).order_by(Museum.name, Museum.museum_id)
        ).all()
        paintings = self.session.scalars(
            select(Painting)
            .where(Painting.museum_id.in_([m.museum_id for m in museums]))
            .options(joinedload(Painting.artist))
            .order_by(Painting.year.is_(None), Painting.year, Painting.name, Painting.painting_id)
        ).all()
        by_museum: dict[str, list[Painting]] = {m.museum_id: [] for m in museums}
        for p in paintings:
            by_museum[p.museum_id].append(p)
        return [(m, by_museum[m.museum_id]) for m in museums]

    def get_museum(self, museum_id: str) -> tuple[Museum, int] | None:
        stmt = self._with_counts(Museum, Museum.museum_id, Painting.museum_id).where(
            Museum.museum_id == museum_id
        )
        row = self.session.execute(stmt).one_or_none()
        return (row[0], row[1]) if row else None

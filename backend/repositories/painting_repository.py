from sqlalchemy import select
from sqlalchemy.orm import Session


from backend.models.models import Painting

class PaintingRepository:
    def __init__(self, session: Session) -> None:
        self.session= session

    def find_by_style(self, style: str, limit: int=20)-> list[Painting]:
        stmt = (
            select(Painting)
            .where(Pating.style == style)
            .order_by(Painting.name)
            .limit(limit)
        )
        return list(self.session.scalars(stmt))

"""Recommendation logic lives here. Write your own in the methods below."""
from sqlalchemy.orm import Session

from backend.models.models import Painting


class RecommendationService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def similar_paintings(self, painting_id: str, limit: int = 6) -> list[Painting]:
        """Paintings similar to `painting_id`, best first. Stub: no recommendations yet."""
        return []

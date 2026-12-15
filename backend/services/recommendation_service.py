"""Recommendation logic lives here. Write your own in the methods below.

Both methods return painting QIDs (best first), not ORM rows: the API loads the
paintings from the ids, keeping their order and dropping ids it doesn't know.
"""
from sqlalchemy.orm import Session


class RecommendationService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def similar_paintings(self, painting_id: str, limit: int = 6) -> list[str]:
        """QIDs of paintings similar to `painting_id`, best first. Stub: none yet."""
        return []

    def for_user(self, user_id: str, limit: int = 12) -> list[str]:
        """QIDs recommended to a member, best first. Stub: none yet. Not routed yet."""
        return []

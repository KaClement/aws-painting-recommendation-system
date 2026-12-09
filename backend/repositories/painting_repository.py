from sqlalchemy import select
from sqlalchemy.orm import Session


from backend.models.models import Painting, Artist, Museum

class PaintingRepository:
    def __init__(self, session: Session) -> None:
        self.session= session
    
    """ CREATE, UPDATE, DELETE """
    def add():
        pass
    def update():
        pass
    def delete():
        pass

    """ FIND BY ... """

    def find_by_name(self, name: str)->list[Painting]:
        stmt = (
            select(Painting)
            .where(Painting.name == name)
            .order_by(Painting.name)


        )
        return list(self.session.scalars(stmt))


    def find_by_style(self, style: str)-> list[Painting]:
        stmt = (
            select(Painting)
            .where(Painting.style == style)
            .order_by(Painting.name)
        )
        return list(self.session.scalars(stmt))


    def find_by_artist(self, fullName:str, limit: int=20)-> list[Painting]:
        stmt = (
            select(Painting)
            .where(Artist.full_name == fullName)
            .order_by(Painting.name)
            .limit(limit)
        )
        return list(self.session.scalars(stmt))


    def find_by_museum()-> list[Painting]:
        pass

    def find_by_subject()->list[Painting]:
        pass

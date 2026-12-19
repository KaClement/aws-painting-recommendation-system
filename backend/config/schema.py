"""Creates the tables at startup. There is no Alembic: create_all() leaves existing tables
alone, so a database made before the member features gets the new columns and enum values here."""
from sqlalchemy import text
from sqlalchemy.engine import Engine

from backend.models.models import Base, InteractionType

_NEW_COLUMNS = [
    ("user_painting_state", "rating", "NUMERIC(2,1)"),
    ("user_painting_state", "seen", "BOOLEAN NOT NULL DEFAULT false"),
    ("user_painting_state", "seen_how", "VARCHAR"),
    ("user_painting_state", "seen_on", "DATE"),
    ("user_painting_state", "watchlist", "BOOLEAN NOT NULL DEFAULT false"),
    ("museums", "lat", "DOUBLE PRECISION"),
    ("museums", "lon", "DOUBLE PRECISION"),
    ("users", "handle", "VARCHAR(30)"),
    ("users", "bio", "VARCHAR"),
    ("users", "picture_url", "VARCHAR"),
    ("users", "banner_painting_id", "VARCHAR REFERENCES paintings (painting_id) ON DELETE SET NULL"),
    ("user_painting_interactions", "rating", "NUMERIC(2,1)"),
    ("user_painting_interactions", "list_id", "INTEGER"),
]


def ensure_schema(engine: Engine) -> None:
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        for table, column, ddl in _NEW_COLUMNS:
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {ddl}"))
        # create_all() builds this index only with a new users table.
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_handle ON users (handle)"))
    # A value added in a transaction can't be used until it commits, so this gets its own.
    with engine.begin() as conn:
        for event in InteractionType:
            conn.execute(text(f"ALTER TYPE interaction_type ADD VALUE IF NOT EXISTS '{event.name}'"))

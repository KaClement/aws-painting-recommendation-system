"""Load the CSVs in data/ into the database defined by DATABASE_URL.

Usage (from the repo root):
    DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/paintings \
        python -m scripts.load_csv

Re-running is safe: existing rows in the three tables are deleted first,
all inside one transaction.
"""

from pathlib import Path

import pandas as pd
from sqlalchemy import delete, insert

from backend.config.db import SessionLocal, engine
from backend.models.models import Artist, Base, Museum, Painting

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def read(name: str, columns: list[str]) -> pd.DataFrame:
    return pd.read_csv(DATA_DIR / name, usecols=columns)


def to_rows(df: pd.DataFrame) -> list[dict]:
    """DataFrame -> list of dicts, with NaN replaced by None (SQL NULL).

    Ids are string columns (Wikidata QIDs), so the CSV integer ids become "123".
    """
    ids = [c for c in df.columns if c.endswith("_id")]
    df = df.astype({c: "string" for c in ids})
    return df.astype(object).where(df.notna(), None).to_dict("records")


def build_artists() -> pd.DataFrame:
    return read(
        "artist.csv",
        ["artist_id", "full_name", "first_name", "last_name",
         "nationality", "style", "birth", "death"],
    )


def build_museums() -> pd.DataFrame:
    return read("museum.csv", ["museum_id", "name", "address", "city"])


def build_paintings() -> pd.DataFrame:
    works = (
        read("work.csv", ["work_id", "name", "artist_id", "style", "museum_id"])
        .drop_duplicates("work_id")
    )
    works["museum_id"] = works["museum_id"].astype("Int64")

    # subject: a work can have up to 3 -> "Portraits, Musics"
    subjects = (
        read("subject.csv", ["work_id", "subject"])
        .drop_duplicates()
        .groupby("work_id")["subject"]
        .agg(", ".join)
    )

    # link: a work can have several images -> keep the first full-size url
    links = (
        read("image_link.csv", ["work_id", "url"])
        .drop_duplicates("work_id")
        .rename(columns={"url": "link"})
        .set_index("work_id")
    )

    # size: product_size gives the canvas sizes a work is sold in (up to 20).
    # Some size_ids are garbage ("#VALUE!", "16.223"), so keep only ids that
    # exist in canvas_size, then join the labels from smallest to largest.
    canvas = read("canvas_size.csv", ["size_id", "width", "height", "label"])
    products = read("product_size.csv", ["work_id", "size_id"])
    products["size_id"] = pd.to_numeric(products["size_id"], errors="coerce")
    sizes = (
        products.dropna()
        .astype({"size_id": int})
        .drop_duplicates()
        .merge(canvas, on="size_id")
        .sort_values(["width", "height"])
        .rename(columns={"label": "size"})
        .groupby("work_id")["size"]
        .agg(" | ".join)
    )

    return (
        works.join(subjects, on="work_id")
        .join(links, on="work_id")
        .join(sizes, on="work_id")
        .rename(columns={"work_id": "painting_id"})
    )


def main() -> None:
    print(f"Loading into {engine.url.render_as_string(hide_password=True)}")
    Base.metadata.create_all(engine)

    tables = [
        (Museum, build_museums()),
        (Artist, build_artists()),
        (Painting, build_paintings()),
    ]

    with SessionLocal.begin() as session:
        # children first on delete, parents first on insert (foreign keys)
        for model, _ in reversed(tables):
            session.execute(delete(model))
        for model, df in tables:
            session.execute(insert(model), to_rows(df))
            print(f"  {model.__tablename__}: {len(df)} rows")

    print("Done.")


if __name__ == "__main__":
    main()

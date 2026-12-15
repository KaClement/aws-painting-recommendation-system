"""Load the most famous Goya paintings from Wikidata into the database and
download their images.

Usage (from the repo root):
    python -m scripts.load_wikidata            # 10 paintings
    python -m scripts.load_wikidata --limit 25
    python -m scripts.load_wikidata --artist Q5593      # another painter, by QID (Q5432 = Goya)

Safe to re-run: rows are upserted by QID, nothing is dropped, so users and
interactions survive. An image already on disk is not downloaded again.

Images: Commons' Special:FilePath redirects to the file; `?width=1280` returns a
1280 px copy (asking for more returns the multi-megabyte original). Saved as
data/images/<QID>.jpg, which .gitignore keeps out of git. `paintings.link` keeps
the Commons URL, which the frontend uses for the image credit.

"Famous" = number of Wikipedia sitelinks (language editions with an article).
"""

import argparse
import time
from pathlib import Path

import requests
from sqlalchemy import func, select

from backend.config.db import SessionLocal, engine
from backend.config.settings import IMAGES_DIR
from backend.models.models import Artist, Base, Museum, Painting

SPARQL_URL = "https://query.wikidata.org/sparql"
# Wikimedia asks automated clients for a descriptive User-Agent
HEADERS = {"User-Agent": "painting-recsys/0.1 (learning project)"}
DEFAULT_ARTIST = "Q5432"  # Francisco Goya
IMAGE_WIDTH = 1280

PAINTINGS_QUERY = """
SELECT ?painting ?paintingLabel ?image ?collection ?height ?width ?sitelinks
       (MIN(YEAR(?inception)) AS ?year)
       (GROUP_CONCAT(DISTINCT ?genreLabel; separator=", ") AS ?genres)
       (GROUP_CONCAT(DISTINCT ?movementLabel; separator=", ") AS ?movements)
WHERE {
  ?painting wdt:P31 wd:Q3305213 ;          # instance of painting
            wdt:P170 wd:%(artist)s ;       # creator
            wikibase:sitelinks ?sitelinks .
  OPTIONAL { ?painting wdt:P18 ?image }
  OPTIONAL {                                # current collection only (no end time)
    ?painting p:P195 ?st . ?st ps:P195 ?collection .
    FILTER NOT EXISTS { ?st pq:P582 ?end }
  }
  OPTIONAL { ?painting wdt:P571 ?inception }
  OPTIONAL { ?painting wdt:P2048 ?height }
  OPTIONAL { ?painting wdt:P2049 ?width }
  OPTIONAL { ?painting wdt:P136 ?genre . ?genre rdfs:label ?genreLabel .
             FILTER(LANG(?genreLabel) = "en") }
  OPTIONAL { ?painting wdt:P135 ?mov . ?mov rdfs:label ?movementLabel .
             FILTER(LANG(?movementLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?painting ?paintingLabel ?image ?collection ?height ?width ?sitelinks
ORDER BY DESC(?sitelinks)
LIMIT %(limit)d
"""

ARTIST_QUERY = """
SELECT ?artistLabel
       (SAMPLE(?givenLabel) AS ?given) (SAMPLE(?familyLabel) AS ?family)
       (GROUP_CONCAT(DISTINCT ?countryLabel; separator=", ") AS ?nationality)
       (GROUP_CONCAT(DISTINCT ?movementLabel; separator=", ") AS ?movements)
       (MIN(YEAR(?birth)) AS ?birthYear) (MIN(YEAR(?death)) AS ?deathYear)
WHERE {
  VALUES ?artist { wd:%(artist)s }
  OPTIONAL { ?artist wdt:P735 ?g . ?g rdfs:label ?givenLabel . FILTER(LANG(?givenLabel) = "en") }
  OPTIONAL { ?artist wdt:P734 ?f . ?f rdfs:label ?familyLabel . FILTER(LANG(?familyLabel) = "en") }
  OPTIONAL { ?artist wdt:P27 ?c . ?c rdfs:label ?countryLabel . FILTER(LANG(?countryLabel) = "en") }
  OPTIONAL { ?artist wdt:P135 ?m . ?m rdfs:label ?movementLabel . FILTER(LANG(?movementLabel) = "en") }
  OPTIONAL { ?artist wdt:P569 ?birth }
  OPTIONAL { ?artist wdt:P570 ?death }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?artistLabel
"""

MUSEUMS_QUERY = """
SELECT ?museum ?museumLabel (SAMPLE(?address) AS ?addr) (SAMPLE(?cityLabel) AS ?city)
       (SAMPLE(?countryLabel) AS ?country)
WHERE {
  VALUES ?museum { %(museums)s }
  OPTIONAL { ?museum wdt:P6375 ?address }
  OPTIONAL { ?museum wdt:P131 ?c . ?c rdfs:label ?cityLabel . FILTER(LANG(?cityLabel) = "en") }
  OPTIONAL { ?museum wdt:P17 ?co . ?co rdfs:label ?countryLabel . FILTER(LANG(?countryLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?museum ?museumLabel
"""


def sparql(query: str) -> list[dict[str, str]]:
    """Run a query, return rows as {variable: value} (empty strings -> missing)."""
    r = requests.get(
        SPARQL_URL,
        params={"query": query, "format": "json"},
        headers=HEADERS,
        timeout=60,
    )
    r.raise_for_status()
    return [
        {k: v["value"] for k, v in b.items() if v["value"] != ""}
        for b in r.json()["results"]["bindings"]
    ]


def qid(uri: str | None) -> str | None:
    return uri.rsplit("/", 1)[-1] if uri else None


def commons_url(uri: str | None) -> str | None:
    """P18 comes back as http://commons.wikimedia.org/wiki/Special:FilePath/<file>."""
    return uri.replace("http://", "https://", 1) if uri else None


def size_label(height: str | None, width: str | None) -> str | None:
    # Wikidata stores most painting dimensions in centimetres
    if height and width:
        return f"{float(height):g} x {float(width):g} cm"
    return None


def fetch_paintings(artist: str, limit: int) -> list[dict[str, str]]:
    rows = sparql(PAINTINGS_QUERY % {"artist": artist, "limit": limit * 2})
    seen, out = set(), []
    for row in rows:  # a painting may still come back twice (2 current collections)
        if row["painting"] not in seen:
            seen.add(row["painting"])
            out.append(row)
    return out[:limit]


def download_image(link: str, dest: Path, attempts: int = 4) -> bool:
    """Fetch the 1280 px copy to `dest`. Returns False when Commons doesn't give a JPEG."""
    for attempt in range(attempts):
        r = requests.get(link, params={"width": IMAGE_WIDTH}, headers=HEADERS, timeout=60)
        if r.status_code in (429, 503):  # Commons rate limit: back off, then retry
            time.sleep(2 ** (attempt + 1))
            continue
        r.raise_for_status()
        if r.headers.get("content-type", "").split(";")[0] != "image/jpeg":
            return False
        # write then rename, so an interrupted run never leaves a truncated file
        tmp = dest.with_suffix(".part")
        tmp.write_bytes(r.content)
        tmp.replace(dest)
        return True
    r.raise_for_status()
    return False


def build_rows(
    artist_id: str,
    artist: dict[str, str],
    painting_rows: list[dict[str, str]],
    museum_rows: list[dict[str, str]],
) -> tuple[Artist, list[Museum], list[Painting]]:
    """SPARQL rows -> ORM objects. A painting's museum is kept only if that museum was fetched."""
    artist_row = Artist(
        artist_id=artist_id,
        full_name=artist["artistLabel"],
        first_name=artist.get("given"),
        last_name=artist.get("family"),
        nationality=artist.get("nationality"),
        style=artist.get("movements"),
        birth=int(artist["birthYear"]) if "birthYear" in artist else None,
        death=int(artist["deathYear"]) if "deathYear" in artist else None,
    )
    museums = [
        Museum(
            museum_id=qid(m["museum"]),
            name=m["museumLabel"],
            address=m.get("addr"),
            city=m.get("city"),
            country=m.get("country"),
        )
        for m in museum_rows
    ]
    known = {m.museum_id for m in museums}
    paintings = []
    for p in painting_rows:
        museum_qid = qid(p.get("collection"))
        paintings.append(Painting(
            painting_id=qid(p["painting"]),
            name=p["paintingLabel"],
            artist_id=artist_id,
            style=p.get("movements"),
            size=size_label(p.get("height"), p.get("width")),
            year=int(p["year"]) if "year" in p else None,
            museum_id=museum_qid if museum_qid in known else None,
            link=commons_url(p.get("image")),
            subject=p.get("genres"),
        ))
    return artist_row, museums, paintings


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10)
    parser.add_argument("--artist", default=DEFAULT_ARTIST, help="Wikidata QID of the painter")
    args = parser.parse_args()

    Base.metadata.create_all(engine)
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)

    print("Querying Wikidata...")
    try:
        painting_rows = fetch_paintings(args.artist, args.limit)
        [artist] = sparql(ARTIST_QUERY % {"artist": args.artist})
        museum_ids = sorted({qid(p["collection"]) for p in painting_rows if "collection" in p})
        museum_rows = (
            sparql(MUSEUMS_QUERY % {"museums": " ".join(f"wd:{q}" for q in museum_ids)}) if museum_ids else []
        )
    except requests.RequestException as e:
        # Keep `docker compose up` usable offline or while Wikidata is down, but
        # fail loudly when there is nothing to show yet.
        with SessionLocal() as session:
            loaded = session.scalar(select(func.count()).select_from(Painting))
        if not loaded:
            raise
        print(f"Wikidata unreachable ({e}); keeping the {loaded} paintings already loaded.")
        return

    artist_row, museums, paintings = build_rows(args.artist, artist, painting_rows, museum_rows)

    print(f"Upserting into {engine.url.render_as_string(hide_password=True)}")
    with SessionLocal.begin() as session:
        session.merge(artist_row)
        for m in museums:
            session.merge(m)
        session.flush()  # parents first, so the paintings' foreign keys resolve
        for p in paintings:
            session.merge(p)

    for p in paintings:
        dest = IMAGES_DIR / f"{p.painting_id}.jpg"
        if not p.link:
            status = "no image on Wikidata"
        elif dest.exists():
            status = "image kept"
        else:
            status = "image downloaded" if download_image(p.link, dest) else "image skipped (not a JPEG)"
        print(f"  {p.painting_id:<10} {p.name:<40} {status}")

    print(f"Done: 1 artist, {len(museums)} museums, {len(paintings)} paintings.")


if __name__ == "__main__":
    main()

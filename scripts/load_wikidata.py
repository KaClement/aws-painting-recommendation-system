"""Load famous paintings from Wikidata into the database and download their images.

Usage (from the repo root):
    python -m scripts.load_wikidata                     # the 100 most famous paintings, all painters
    python -m scripts.load_wikidata --limit 50
    python -m scripts.load_wikidata --artist Q5432      # one painter's 10 most famous (Q5432 = Goya)
    python -m scripts.load_wikidata --artist Q5593 --limit 25

Safe to re-run: rows are upserted by QID, nothing is dropped, so users and
interactions survive. An image already on disk is not downloaded again.

Images: Commons' Special:FilePath redirects to the file; `?width=1280` returns a
1280 px copy (asking for more returns the multi-megabyte original). Saved as
data/images/<QID>.jpg, which .gitignore keeps out of git. `paintings.link` keeps
the Commons URL, which the frontend uses for the image credit. A painting whose
file Commons answers 404 for keeps its row and gets no image.

"Famous" = number of Wikipedia sitelinks (language editions with an article).
Sorting every painting on Wikidata by sitelinks in one query runs into the query
service's 60 s limit, so the default run reads sitelink bands from the top down
(TOP_BANDS) until it has enough paintings, then asks for their details, painters
and museums VALUES_BATCH QIDs at a time.
"""

import argparse
import time
from itertools import batched
from pathlib import Path

import requests
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from backend.config.db import SessionLocal, engine
from backend.config.settings import IMAGES_DIR
from backend.models.models import Artist, Base, Museum, Painting

SPARQL_URL = "https://query.wikidata.org/sparql"
# Wikimedia asks automated clients for a descriptive User-Agent
HEADERS = {"User-Agent": "painting-recsys/0.1 (learning project)"}
ENTITY = "http://www.wikidata.org/entity/"
IMAGE_WIDTH = 1280
TOP_LIMIT, ARTIST_LIMIT = 100, 10
# Lower bounds of the sitelink bands, highest first. The count of items grows
# fast as sitelinks drop and each band query reads every item in its range, so
# the bands narrow on the way down: each took 2 to 13 s when measured in
# December 2026. Together they hold about 200 paintings: a [22, 24) band got a
# 502, so a larger --limit loads only what these bands hold.
TOP_BANDS = (60, 45, 38, 34, 31, 28, 26, 24)
VALUES_BATCH = 50  # QIDs per VALUES query
# 429: rate limit. 502 and 503: the query service's gateway answered them for
# light queries while it was busy (December 2026), and the next try worked.
RETRY_STATUS = (429, 502, 503)
# A longer Retry-After fails the run instead of stalling it; main() then keeps
# the paintings already loaded.
MAX_RETRY_AFTER = 120

# One sitelink band. rangeSafe lets Blazegraph turn the FILTER into a range scan
# of the sitelinks index, and optimizer "None" keeps that scan first: starting
# from "instance of painting" reads every painting and reaches the 60 s limit.
TOP_QUERY = """
SELECT ?painting ?sitelinks WHERE {
  hint:Query hint:optimizer "None" .
  ?painting wikibase:sitelinks ?sitelinks . hint:Prior hint:rangeSafe true .
  FILTER(?sitelinks >= %(low)d && ?sitelinks < %(high)d)
  ?painting wdt:P31 wd:Q3305213 .           # instance of painting
}
"""

# %(match)s picks the paintings: BY_ARTIST or BY_QIDS.
PAINTINGS_QUERY = """
SELECT ?painting ?paintingLabel ?image ?collection ?height ?width ?sitelinks
       (MIN(?c) AS ?creator)
       (MIN(YEAR(?inception)) AS ?year)
       (GROUP_CONCAT(DISTINCT ?genreLabel; separator=", ") AS ?genres)
       (GROUP_CONCAT(DISTINCT ?movementLabel; separator=", ") AS ?movements)
WHERE {
  %(match)s
  ?painting wikibase:sitelinks ?sitelinks .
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
%(limit)s
"""
# One painter's paintings; fetch_paintings sets their creator.
BY_ARTIST = "?painting wdt:P31 wd:Q3305213 ; wdt:P170 wd:%s ."
# Paintings by QID. A painting by several painters keeps the lowest QID; the
# FILTER drops creators that are not items, such as "unknown value".
BY_QIDS = """VALUES ?painting { %s }
  OPTIONAL { ?painting wdt:P170 ?c . FILTER(STRSTARTS(STR(?c), STR(wd:))) }"""

ARTISTS_QUERY = """
SELECT ?artist ?artistLabel
       (SAMPLE(?givenLabel) AS ?given) (SAMPLE(?familyLabel) AS ?family)
       (GROUP_CONCAT(DISTINCT ?countryLabel; separator=", ") AS ?nationality)
       (GROUP_CONCAT(DISTINCT ?movementLabel; separator=", ") AS ?movements)
       (MIN(YEAR(?birth)) AS ?birthYear) (MIN(YEAR(?death)) AS ?deathYear)
WHERE {
  VALUES ?artist { %s }
  OPTIONAL { ?artist wdt:P735 ?g . ?g rdfs:label ?givenLabel . FILTER(LANG(?givenLabel) = "en") }
  OPTIONAL { ?artist wdt:P734 ?f . ?f rdfs:label ?familyLabel . FILTER(LANG(?familyLabel) = "en") }
  OPTIONAL { ?artist wdt:P27 ?c . ?c rdfs:label ?countryLabel . FILTER(LANG(?countryLabel) = "en") }
  OPTIONAL { ?artist wdt:P135 ?m . ?m rdfs:label ?movementLabel . FILTER(LANG(?movementLabel) = "en") }
  OPTIONAL { ?artist wdt:P569 ?birth }
  OPTIONAL { ?artist wdt:P570 ?death }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?artist ?artistLabel
"""

MUSEUMS_QUERY = """
SELECT ?museum ?museumLabel (SAMPLE(?address) AS ?addr) (SAMPLE(?cityLabel) AS ?city)
       (SAMPLE(?countryLabel) AS ?country)
WHERE {
  VALUES ?museum { %s }
  OPTIONAL { ?museum wdt:P6375 ?address }
  OPTIONAL { ?museum wdt:P131 ?c . ?c rdfs:label ?cityLabel . FILTER(LANG(?cityLabel) = "en") }
  OPTIONAL { ?museum wdt:P17 ?co . ?co rdfs:label ?countryLabel . FILTER(LANG(?countryLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?museum ?museumLabel
"""


def get(url: str, params: dict, attempts: int = 4) -> requests.Response:
    """GET with the descriptive User-Agent. On a RETRY_STATUS answer, wait as long
    as its Retry-After says (Wikimedia sends seconds), or 2, 4, 8 s without one,
    then try again."""
    for attempt in range(1, attempts + 1):
        r = requests.get(url, params=params, headers=HEADERS, timeout=60)
        if r.status_code not in RETRY_STATUS or attempt == attempts:
            break
        header = r.headers.get("Retry-After", "")
        wait = int(header) if header.isdigit() else 2**attempt
        if wait > MAX_RETRY_AFTER:
            break
        print(f"  HTTP {r.status_code}, retrying in {wait} s")
        time.sleep(wait)
    r.raise_for_status()
    return r


def sparql(query: str) -> list[dict[str, str]]:
    """Run a query, return rows as {variable: value} (empty strings -> missing)."""
    r = get(SPARQL_URL, {"query": query, "format": "json"})
    return [
        {k: v["value"] for k, v in b.items() if v["value"] != ""}
        for b in r.json()["results"]["bindings"]
    ]


def sparql_by_qid(query: str, qids: list[str]) -> list[dict[str, str]]:
    """Fill the query's VALUES (%s) with VALUES_BATCH QIDs at a time; join the rows."""
    return [
        row
        for batch in batched(qids, VALUES_BATCH)
        for row in sparql(query % " ".join(f"wd:{q}" for q in batch))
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


def first_per_painting(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    """A painting comes back once per current collection and per image; keep its first row
    whose collection is an item, else its first row. A collection given as "unknown value"
    comes back as a blank node (.well-known/genid/<hash>), not an item, so it counts as none:
    a painting whose only current collection is unknown gets no museum."""
    kept: dict[str, dict[str, str]] = {}
    for row in rows:
        row = {k: v for k, v in row.items() if k != "collection" or v.startswith(ENTITY)}
        first = kept.setdefault(row["painting"], row)
        if "collection" in row and "collection" not in first:
            kept[row["painting"]] = row
    return list(kept.values())


def fetch_paintings(artist: str, limit: int) -> list[dict[str, str]]:
    """One painter's `limit` paintings with the most sitelinks."""
    query = PAINTINGS_QUERY % {"match": BY_ARTIST % artist, "limit": f"LIMIT {limit * 2}"}
    rows = first_per_painting(sparql(query))[:limit]
    for row in rows:
        row["creator"] = ENTITY + artist
    return rows


def rank_top_paintings(limit: int) -> list[str]:
    """QIDs of the `limit` paintings with the most sitelinks, most first. Each band
    returns all its paintings, so once the bands read hold `limit`, no lower band
    can outrank them."""
    found: list[tuple[int, str]] = []
    high = 1_000_000  # above any sitelink count
    for low in TOP_BANDS:
        band = sparql(TOP_QUERY % {"low": low, "high": high})
        found += [(int(r["sitelinks"]), qid(r["painting"])) for r in band]
        if len(found) >= limit:
            break
        high = low
    found.sort(key=lambda f: (-f[0], int(f[1][1:])))  # ties: lower QID first
    return [q for _, q in found[:limit]]


def fetch_top_paintings(limit: int) -> list[dict[str, str]]:
    """The `limit` paintings with the most sitelinks across all painters, most first."""
    top = rank_top_paintings(limit)
    rows = first_per_painting(sparql_by_qid(PAINTINGS_QUERY % {"match": BY_QIDS, "limit": ""}, top))
    rank = {q: i for i, q in enumerate(top)}
    return sorted(rows, key=lambda r: rank[qid(r["painting"])])


def download_image(link: str, dest: Path) -> str:
    """Fetch the 1280 px copy to `dest`; return the status the run prints for the painting."""
    try:
        r = get(link, {"width": IMAGE_WIDTH})
    except requests.HTTPError as e:
        # Wikidata can still name a file Commons has deleted: "Magritte treachery.jpg"
        # answered 404 in December 2026. Skipping it lets the run finish, which compose
        # waits for before it starts the backend.
        if e.response is not None and e.response.status_code == 404:
            return "image skipped (Commons answered 404)"
        raise
    if r.headers.get("content-type", "").split(";")[0] != "image/jpeg":
        return "image skipped (not a JPEG)"
    # write then rename, so an interrupted run never leaves a truncated file
    tmp = dest.with_suffix(".part")
    tmp.write_bytes(r.content)
    tmp.replace(dest)
    return "image downloaded"


def build_rows(
    painting_rows: list[dict[str, str]],
    artist_rows: list[dict[str, str]],
    museum_rows: list[dict[str, str]],
) -> tuple[list[Artist], list[Museum], list[Painting]]:
    """SPARQL rows -> ORM objects. A painting keeps its painter and museum only if they were fetched."""
    artists = [
        Artist(
            artist_id=qid(a["artist"]),
            full_name=a["artistLabel"],
            first_name=a.get("given"),
            last_name=a.get("family"),
            nationality=a.get("nationality"),
            style=a.get("movements"),
            birth=int(a["birthYear"]) if "birthYear" in a else None,
            death=int(a["deathYear"]) if "deathYear" in a else None,
        )
        for a in artist_rows
    ]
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
    known_artists = {a.artist_id for a in artists}
    known_museums = {m.museum_id for m in museums}
    paintings = []
    for p in painting_rows:
        artist_qid, museum_qid = qid(p.get("creator")), qid(p.get("collection"))
        paintings.append(Painting(
            painting_id=qid(p["painting"]),
            name=p["paintingLabel"],
            artist_id=artist_qid if artist_qid in known_artists else None,
            style=p.get("movements"),
            size=size_label(p.get("height"), p.get("width")),
            year=int(p["year"]) if "year" in p else None,
            museum_id=museum_qid if museum_qid in known_museums else None,
            link=commons_url(p.get("image")),
            subject=p.get("genres"),
        ))
    return artists, museums, paintings


def remove_unknown_value_museums(session: Session) -> int:
    """Delete the museums whose id is not a QID, after unlinking their paintings, and return
    how many. A database loaded before first_per_painting dropped "unknown value" collections
    holds one per such collection, keyed and named by the blank node's hash."""
    not_a_qid = ~Museum.museum_id.regexp_match(r"^Q[0-9]+$")
    session.execute(
        update(Painting)
        .where(Painting.museum_id.in_(select(Museum.museum_id).where(not_a_qid)))
        .values(museum_id=None)
    )
    return session.execute(delete(Museum).where(not_a_qid)).rowcount


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--artist", help="Wikidata QID of one painter (Q5432 = Goya); without it, the most famous paintings of all"
    )
    parser.add_argument(
        "--limit", type=int, help=f"how many paintings (default {TOP_LIMIT}, or {ARTIST_LIMIT} with --artist)"
    )
    args = parser.parse_args()
    limit = args.limit or (ARTIST_LIMIT if args.artist else TOP_LIMIT)

    Base.metadata.create_all(engine)
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)

    print("Querying Wikidata...")
    try:
        painting_rows = fetch_paintings(args.artist, limit) if args.artist else fetch_top_paintings(limit)
        painters = sorted({qid(p["creator"]) for p in painting_rows if "creator" in p})
        collections = sorted({qid(p["collection"]) for p in painting_rows if "collection" in p})
        artist_rows = sparql_by_qid(ARTISTS_QUERY, painters)
        museum_rows = sparql_by_qid(MUSEUMS_QUERY, collections)
    except requests.RequestException as e:
        # Keep `docker compose up` usable offline or while Wikidata is down, but
        # fail loudly when there is nothing to show yet.
        with SessionLocal() as session:
            loaded = session.scalar(select(func.count()).select_from(Painting))
        if not loaded:
            raise
        print(f"Wikidata unreachable ({e}); keeping the {loaded} paintings already loaded.")
        return

    artists, museums, paintings = build_rows(painting_rows, artist_rows, museum_rows)

    print(f"Upserting into {engine.url.render_as_string(hide_password=True)}")
    with SessionLocal.begin() as session:
        if removed := remove_unknown_value_museums(session):
            print(f"  removed {removed} museums named by an unknown value's hash")
        for parent in [*artists, *museums]:
            session.merge(parent)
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
            status = download_image(p.link, dest)
        print(f"  {p.painting_id:<10} {p.name:<40} {status}")

    print(f"Done. Artists: {len(artists)}, museums: {len(museums)}, paintings: {len(paintings)}.")


if __name__ == "__main__":
    main()

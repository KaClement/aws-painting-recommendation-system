"""Replace the database content with the most famous Goya paintings from Wikidata.

Usage (from the repo root):
    python -m scripts.load_wikidata            # 10 paintings
    python -m scripts.load_wikidata --limit 25

WARNING: drops and recreates the paintings / artists / museums tables.

Images (option A): we do not download anything. `paintings.link` stores the
Wikimedia Commons Special:FilePath URL, which redirects to the file; append
`?width=800` to get a thumbnail. Copying to S3 (option B) can come later.

"Famous" = number of Wikipedia sitelinks (language editions with an article).
"""

import argparse
from urllib.parse import unquote

import requests

from backend.config.db import SessionLocal, engine
from backend.models.models import Artist, Base, Museum, Painting

SPARQL_URL = "https://query.wikidata.org/sparql"
# Wikimedia asks automated clients for a descriptive User-Agent
HEADERS = {"User-Agent": "painting-recsys/0.1 (learning project)"}
GOYA = "Q5432"

PAINTINGS_QUERY = """
SELECT ?painting ?paintingLabel ?image ?collection ?height ?width ?sitelinks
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
WHERE {
  VALUES ?museum { %(museums)s }
  OPTIONAL { ?museum wdt:P6375 ?address }
  OPTIONAL { ?museum wdt:P131 ?c . ?c rdfs:label ?cityLabel . FILTER(LANG(?cityLabel) = "en") }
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


def fetch_paintings(limit: int) -> list[dict[str, str]]:
    rows = sparql(PAINTINGS_QUERY % {"artist": GOYA, "limit": limit * 2})
    seen, out = set(), []
    for row in rows:  # a painting may still come back twice (2 current collections)
        if row["painting"] not in seen:
            seen.add(row["painting"])
            out.append(row)
    return out[:limit]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()

    print("Querying Wikidata...")
    paintings = fetch_paintings(args.limit)
    [artist] = sparql(ARTIST_QUERY % {"artist": GOYA})
    museum_ids = sorted({p["collection"].rsplit("/", 1)[-1] for p in paintings if "collection" in p})
    museums = sparql(MUSEUMS_QUERY % {"museums": " ".join(f"wd:{q}" for q in museum_ids)})

    print(f"Recreating tables in {engine.url.render_as_string(hide_password=True)}")
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)

    with SessionLocal.begin() as session:
        goya = Artist(
            artist_id=GOYA,
            full_name=artist["artistLabel"],
            first_name=artist.get("given"),
            last_name=artist.get("family"),
            nationality=artist.get("nationality"),
            style=artist.get("movements"),
            birth=int(artist["birthYear"]) if "birthYear" in artist else None,
            death=int(artist["deathYear"]) if "deathYear" in artist else None,
        )
        museum_by_qid = {
            qid(m["museum"]): Museum(
                museum_id=qid(m["museum"]),
                name=m["museumLabel"],
                address=m.get("addr"),
                city=m.get("city"),
            )
            for m in museums
        }
        session.add_all([goya, *museum_by_qid.values()])
        session.flush()  # parents first, so the paintings' foreign keys resolve

        for p in paintings:
            museum_qid = qid(p.get("collection"))
            session.add(Painting(
                painting_id=qid(p["painting"]),
                name=p["paintingLabel"],
                artist_id=GOYA,
                style=p.get("movements"),
                size=size_label(p.get("height"), p.get("width")),
                museum_id=museum_qid if museum_qid in museum_by_qid else None,
                link=commons_url(p.get("image")),
                subject=p.get("genres"),
            ))
            print(f"  {p['paintingLabel']:<40} {unquote(qid(p.get('image')) or '-')}")

    print(f"Done: 1 artist, {len(museum_by_qid)} museums, {len(paintings)} paintings.")


if __name__ == "__main__":
    main()

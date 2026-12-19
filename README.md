# Painting Recommendation App

## Architecture

![Architecture v1](docs/architecture_v1.png)

## Run it

Needs Docker with Compose. From a fresh clone:

```sh
cp .env.example .env
mkdir -p data/images
docker compose up --build
```

`mkdir` makes `data/images` yours: if Docker created it, it would belong to root. If `id -u` or `id -g` is not 1000, edit `UID` and `GID` in `.env`.

Then open http://localhost:5173.

- `db` is Postgres. `loader` runs once: it fetches the 100 most famous paintings of all painters from Wikidata (most Wikipedia language editions with an article), upserts them with their painters and museums by QID and downloads each image at 1280 px to `data/images/<QID>.jpg` (git ignores `data/`). Its queries took 30 seconds to 2 minutes in testing, and the first run downloads about 45 MB of images. `backend` starts after it, and `frontend` is the Vite dev server.
- The API is at http://localhost:8000/api (interactive docs at `/docs`) and the images at `/images`. Vite proxies both, so the frontend only talks to its own origin.
- Backend and frontend reload when you edit `backend/`, `scripts/` or `frontend/src/`.
- Re-run the loader any time with `docker compose run --rm loader`. To load one painter's 10 most famous paintings instead, run `docker compose run --rm loader python -m scripts.load_wikidata --artist Q5432` (Goya); `--limit N` changes the count. If Wikidata is down or asks it to wait more than two minutes, and paintings are already loaded, it keeps them and exits normally. It never drops tables, so rows other than the catalogue are kept, and images already on disk are not downloaded again.
- Paintings come from Wikidata (CC0) and images from Wikimedia Commons; each painting page links the image's Commons page, which has its author and licence.
- Sign-in uses OAuth with Google and GitHub; a provider whose id and secret are empty in `.env` gets no button. Register a Google web client with the redirect `http://localhost:5173/api/auth/google/callback` and a GitHub OAuth App with the callback `http://localhost:5173/api/auth/github/callback` (see `.env.example`; change `PUBLIC_URL` if you serve the site elsewhere). Signed out you can browse and read reviews; every member feature (seen, rating, watchlist, likes, reviews, lists) answers 401 until you sign in. The session is a signed cookie holding only your user id, valid 30 days; its key is `SESSION_SECRET`, or one generated into `data/session.key`. Startup deletes the old stand-in member `you` with its data.
  - Accounts match on the provider's id, so signing in with Google and with GitHub makes two members, even with the same email.
- Every member has a public profile at `/members/<handle>` (also `/profile` for your own): name, bio, four favourite paintings you have seen, a banner taken from one, an uploaded or provider picture, and tabs for activity, seen, liked, rated, reviews and lists. Watchlist and Viewed tabs show only to their owner, and the API answers 404 to anyone else. The handle is made from the display name at first sign-in and can be edited; edit your profile with Edit profile on your own page. Uploaded pictures (PNG, JPEG or WebP, up to 2 MB) are saved under `data/images/members` and served at `/images/members`.
- Every painter has a page at `/artists/<QID>` (Goya is `/artists/Q5432`), opened from the artist's name on a painting page or under a painting. It shows their birth and death years, nationality and movements from Wikidata, a link to their Wikidata page, and their paintings in the catalogue, sorted by year or name. Style and decade filters appear when the paintings have more than one; the choices stay in the address, so a filtered page can be shared.
- `/museums` lists every museum with its city, country and painting count, most paintings first or by name. Each museum has a page at `/museums/<QID>` (the Prado is `/museums/Q160112`), opened from the museum's name on a painting page or from the Museums link in the header. It shows the address, city and country, a link to its Wikidata page, a link to the address on OpenStreetMap, a small map centred on the museum (other museums as grey pins) with a link to it on the museums map, and its paintings sorted by year or name, the choice kept in the address. Signed in, it also says how many of its paintings you marked seen in person, from `GET /api/me/museums/<QID>/seen`. The catalogue holds no opening hours. The map is Leaflet on OpenStreetMap's own tiles, recoloured to Videre's dark theme in CSS, and loads only on the two museum pages; Ctrl or Cmd + scroll zooms it (two fingers on a phone). Museums get `lat` and `lon` from Wikidata's coordinates (P625), or those of what the museum is part of, located in or owned by (P361, P276, P749); a museum with none gets no pin. On `/museums` the map sits above the list: gold pins show painting counts and cluster with summed counts, a pin opens a card with up to four paintings, hovering a row lights its pin, and Paintings by (kept as `?artist=<QID>`) narrows map and list to one painter. `/museums?museum=<QID>` opens that museum's card. `GET /api/museums/map` returns every museum with coordinates, its count and its paintings in one call.
- Opening a painting page while signed in records a `view` event and adds one to the painting's view count, which feeds the Viewed tab.
- Each member change also appends an event to the `user_painting_interactions` table (seen, rate, like, watchlist, review, list_add and so on), which is what your recommender can read. `RecommendationService.for_user` is its entry point.
- There is no migration tool: at startup `backend/config/schema.py` creates missing tables and adds the member columns to an older database.

### Recommendations

`/api/paintings/{id}/similar` calls `RecommendationService.similar_paintings` in `backend/services/recommendation_service.py`. It returns `[]` until you write it.

### Tests

```sh
pip install -r requirements-dev.txt
docker run --rm -d -p 55432:5432 -e POSTGRES_PASSWORD=pw -e POSTGRES_DB=videre_test postgres:17-alpine
export TEST_DATABASE_URL=postgresql+psycopg://postgres:pw@localhost:55432/videre_test
python -m pytest backend/tests
```

The tests drop and recreate tables in `TEST_DATABASE_URL`, so use a throwaway database whose name contains `test`.

There are no migrations: after pulling a change to the models, reset the database with `docker compose down -v`.

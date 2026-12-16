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
- Sign-in with OAuth is paused: the sign-in buttons do nothing yet. Meanwhile every member feature (seen, rating, watchlist, likes, reviews, lists) belongs to one stand-in member named `you`, created at startup. When sign-in arrives, it replaces `get_current_member` in `backend/config/members.py` and nothing else.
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

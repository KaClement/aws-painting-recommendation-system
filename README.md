# Painting Recommendation App

## Architecture

![Architecture v1](docs/architecture_v1.png)

## Run it

Needs Docker with Compose. From a fresh clone:

```sh
cp .env.example .env
docker compose up --build
```

Then open http://localhost:5173.

- `db` is Postgres. `loader` runs once: it fetches the 10 most famous Goya paintings from Wikidata, upserts them by QID and downloads each image at 1280 px to `data/images/<QID>.jpg` (git ignores `data/`). `backend` starts after it, and `frontend` is the Vite dev server.
- The API is at http://localhost:8000/api (interactive docs at `/docs`) and the images at `/images`. Vite proxies both, so the frontend only talks to its own origin.
- Backend and frontend reload when you edit `backend/`, `scripts/` or `frontend/src/`.
- Re-run the loader any time with `docker compose run --rm loader`. It never drops tables, so rows other than the catalogue are kept, and images already on disk are not downloaded again.
- Paintings come from Wikidata (CC0) and images from Wikimedia Commons; each painting page links the image's Commons page, which has its author and licence.
- Sign-in with OAuth is paused: the sign-in buttons do nothing yet.

### Recommendations

`/api/paintings/{id}/similar` calls `RecommendationService.similar_paintings` in `backend/services/recommendation_service.py`. It returns `[]` until you write it.

### Tests

```sh
pip install -r requirements-dev.txt
python -m pytest backend/tests
```

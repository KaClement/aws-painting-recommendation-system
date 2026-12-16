import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]

# The app imports this before anything reads the environment, so it loads .env itself.
load_dotenv(REPO_ROOT / ".env")

# Shared by the API (serves it at /images) and scripts/load_wikidata.py (fills it).
# Under data/, which .gitignore keeps out of git.
IMAGES_DIR = Path(os.environ.get("IMAGES_DIR", REPO_ROOT / "data" / "images"))

# Where the browser reaches the site. The Vite dev server proxies /api, so the OAuth
# redirect addresses registered with Google and GitHub are PUBLIC_URL + /api/auth/<provider>/callback.
PUBLIC_URL = os.environ.get("PUBLIC_URL", "http://localhost:5173").rstrip("/")

SESSION_DAYS = 30


def provider_credentials(provider: str) -> tuple[str, str] | None:
    """The provider's client id and secret, or None when either is not set."""
    client_id = os.environ.get(f"{provider.upper()}_CLIENT_ID", "").strip()
    secret = os.environ.get(f"{provider.upper()}_CLIENT_SECRET", "").strip()
    return (client_id, secret) if client_id and secret else None


def session_secret() -> str:
    """SESSION_SECRET when set, else a key generated once into data/session.key."""
    configured = os.environ.get("SESSION_SECRET", "").strip()
    if configured:
        return configured
    path = REPO_ROOT / "data" / "session.key"
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        # O_EXCL: two workers starting together must end up with the same key.
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w") as f:
                f.write(secrets.token_urlsafe(48))
    return path.read_text().strip()

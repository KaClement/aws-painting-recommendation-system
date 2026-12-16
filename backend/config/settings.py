import os
import secrets
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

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
        # The key is written whole to a private temp file, then hard-linked into place:
        # link() fails if another worker got there first, and a reader never sees a
        # half-written or empty key, so every worker ends up with the same one.
        tmp = path.with_name(f"session.key.{os.getpid()}.tmp")
        tmp.write_text(secrets.token_urlsafe(48))
        tmp.chmod(0o600)
        try:
            os.link(tmp, path)
        except FileExistsError:
            pass
        finally:
            tmp.unlink()
    key = path.read_text().strip()
    if not key:
        raise RuntimeError(f"{path} is empty: delete it so a new key is generated, or set SESSION_SECRET")
    return key

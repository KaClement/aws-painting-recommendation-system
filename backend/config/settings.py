import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

# Shared by the API (serves it at /images) and scripts/load_wikidata.py (fills it).
# Under data/, which .gitignore keeps out of git.
IMAGES_DIR = Path(os.environ.get("IMAGES_DIR", REPO_ROOT / "data" / "images"))

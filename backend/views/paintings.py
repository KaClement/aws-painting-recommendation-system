from backend.config import settings
from backend.models.models import Painting
from backend.views.schemas import PaintingOut


def painting_out(painting: Painting) -> PaintingOut:
    out = PaintingOut.model_validate(painting)
    # image_url only when the file is there, so the UI never points at a 404.
    # settings.IMAGES_DIR is read at call time so tests can point it at a scratch folder.
    if (settings.IMAGES_DIR / f"{painting.painting_id}.jpg").is_file():
        out.image_url = f"/images/{painting.painting_id}.jpg"
    return out

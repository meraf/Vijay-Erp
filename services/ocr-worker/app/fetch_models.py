"""Build-time only: `python -m app.fetch_models /models` downloads the PaddleOCR models."""
from __future__ import annotations

import os
import sys
from pathlib import Path

from .engines import PaddleEngine
from .ensemble import Ensemble


def main(root: Path) -> None:
    os.environ.setdefault("NO_ALBUMENTATIONS_UPDATE", "1")
    import paddleocr

    dirs = {f"{name}_model_dir": str(root / name) for name in PaddleEngine.MODEL_DIRS}
    paddleocr.PaddleOCR(lang="en", use_angle_cls=False, show_log=False, **dirs)
    if not PaddleEngine.models_present(root):
        raise SystemExit(f"Model download incomplete in {root}")
    extra = Ensemble(root, download=True)
    if not (extra.alpr and extra.easy):
        raise SystemExit("FastALPR or EasyOCR failed to load")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "/models"))

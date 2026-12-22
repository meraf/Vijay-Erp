"""Settings come from the environment only."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    token: str
    max_upload_bytes: int = 8 * 1024 * 1024
    max_pixels: int = 25_000_000
    engine: str = "auto"  # auto | paddle | tesseract
    models_dir: Path = Path("/models")
    cors_origins: tuple[str, ...] = field(default_factory=tuple)
    max_concurrent: int = 2

    def __post_init__(self) -> None:
        if len(self.token) < 16:
            raise ValueError("OCR_WORKER_TOKEN must be set and at least 16 characters long")
        if self.engine not in ("auto", "paddle", "tesseract"):
            raise ValueError("OCR_ENGINE must be auto, paddle or tesseract")


def load_settings(env: dict[str, str] | None = None) -> Settings:
    e = os.environ if env is None else env
    return Settings(
        token=e.get("OCR_WORKER_TOKEN", "").strip(),
        max_upload_bytes=int(e.get("OCR_MAX_UPLOAD_BYTES") or 8 * 1024 * 1024),
        max_pixels=int(e.get("OCR_MAX_PIXELS") or 25_000_000),
        engine=(e.get("OCR_ENGINE") or "auto").lower(),
        models_dir=Path(e.get("OCR_MODELS_DIR") or "/models"),
        cors_origins=tuple(o.strip().rstrip("/") for o in e.get("OCR_CORS_ORIGINS", "").split(",") if o.strip()),
        max_concurrent=max(1, int(e.get("OCR_MAX_CONCURRENT") or 2)),
    )

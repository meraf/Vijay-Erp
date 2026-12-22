"""Plate reading with FastALPR, PaddleOCR, EasyOCR and Plate Recognizer, then a weighted vote."""
from __future__ import annotations

import logging
import os
import threading
from pathlib import Path

import cv2
import numpy as np

from .engines import Candidate, Char, Engines
from .plate import WHITELIST, read_plate

log = logging.getLogger("ocr-worker")
WEIGHTS = {"platerecognizer": 1.2, "fastalpr": 1.0, "paddleocr": 0.9, "easyocr": 0.8, "tesseract": 0.3}
PR_URL = "https://api.platerecognizer.com/v1/plate-reader/"


def plausible(text: str) -> str:
    """Cleaned plate text, or '' for things like the state name or a fleet number."""
    clean = "".join(c for c in text.upper() if c in WHITELIST)
    return clean if 5 <= len(clean) <= 11 and any(c.isdigit() for c in clean) else ""


def vote(reads: list[tuple[str, str, float, tuple | None]], top_n: int) -> list[Candidate]:
    """reads = (engine, text, confidence, bbox). Engines that agree add up."""
    groups: dict[str, dict] = {}
    for engine, raw, conf, bbox in reads:
        text = plausible(raw)
        if not text:
            continue
        group = groups.setdefault(text, {"by": {}, "bbox": None})
        group["by"][engine] = max(conf, group["by"].get(engine, 0.0))
        group["bbox"] = group["bbox"] or bbox
    ranked = sorted(groups.items(), key=lambda kv: sum(WEIGHTS[e] * c for e, c in kv[1]["by"].items()), reverse=True)
    out = []
    for text, g in ranked[:top_n]:
        conf = max(g["by"].values())
        out.append(Candidate(text, conf, [Char(c, conf) for c in text], "ensemble", "1", g["bbox"], tuple(sorted(g["by"]))))
    return out


class Ensemble:
    def __init__(self, models_dir: Path, download: bool = False) -> None:
        self.alpr = self.easy = None
        self.token = os.environ.get("PLATE_RECOGNIZER_TOKEN", "").strip()
        self.regions = [r for r in os.environ.get("PLATE_RECOGNIZER_REGIONS", "").split(",") if r]
        self._lock = threading.Lock()
        home = os.environ.get("HOME")
        try:
            os.environ["HOME"] = str(models_dir / "home")  # FastALPR caches its models under HOME
            from fast_alpr import ALPR

            self.alpr = ALPR(detector_model="yolo-v9-t-384-license-plate-end2end", ocr_model="cct-xs-v2-global-model")
        except Exception as exc:
            log.warning("FastALPR unavailable: %s", exc)
        finally:
            if home is not None:
                os.environ["HOME"] = home
        try:
            import easyocr

            self.easy = easyocr.Reader(["en"], gpu=False, verbose=False, download_enabled=download,
                                       model_storage_directory=str(models_dir / "easyocr"))
        except Exception as exc:
            log.warning("EasyOCR unavailable: %s", exc)

    @property
    def available(self) -> bool:
        return bool(self.alpr or self.easy or self.token)

    def _fastalpr(self, image: np.ndarray) -> list:
        height, width = image.shape[:2]
        reads = []
        for found in self.alpr.predict(image):
            box = found.detection.bounding_box
            x1, y1, x2, y2 = max(0, box.x1), max(0, box.y1), min(width, box.x2), min(height, box.y2)
            text, conf = (found.ocr.text, found.ocr.confidence) if found.ocr else ("", 0.0)
            conf = float(np.mean(conf)) if conf is not None else 0.0
            reads.append((text, conf, (x1, y1, x2, y2)))
        return reads

    def _cloud(self, image: np.ndarray) -> list:
        import requests

        ok, jpg = cv2.imencode(".jpg", image)
        if not ok:
            return []
        res = requests.post(PR_URL, headers={"Authorization": f"Token {self.token}"},
                            data=[("regions", r) for r in self.regions],
                            files={"upload": ("frame.jpg", jpg.tobytes(), "image/jpeg")}, timeout=8)
        res.raise_for_status()  # 403: bad token or quota used up; 429: too fast
        return [("platerecognizer", r["plate"], float(r.get("score", 0)), None) for r in res.json().get("results", [])]

    def read(self, engines: Engines, image: np.ndarray, top_n: int = 5, language: str = "eng") -> list[Candidate]:
        height, width = image.shape[:2]
        reads: list = []
        crop, bbox = image, None

        def attempt(name, work) -> None:
            try:
                work()
            except Exception as exc:  # one engine failing must not lose the others
                log.warning("%s failed: %s", name, type(exc).__name__)

        def detect() -> None:
            nonlocal crop, bbox
            found = self._fastalpr(image)
            if not found:
                return
            text, conf, (x1, y1, x2, y2) = max(found, key=lambda f: f[1])
            bbox = (x1 / width, y1 / height, (x2 - x1) / width, (y2 - y1) / height)
            reads.append(("fastalpr", text, conf, bbox))
            px, py = (x2 - x1) // 12, (y2 - y1) // 8
            part = image[max(0, y1 - py):y2 + py, max(0, x1 - px):x2 + px]
            scale = max(1.0, 160 / part.shape[0])
            crop = cv2.resize(part, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

        def paddle() -> None:
            lines = engines.read(crop, "block", WHITELIST) if bbox else []
            found = lines or read_plate(engines, image, top_n, language)
            reads.extend((engines.name, c.text, c.confidence, bbox) for c in found)

        def easy() -> None:
            reads.extend(("easyocr", text, float(conf), bbox)
                         for _, text, conf in self.easy.readtext(crop, allowlist=WHITELIST))

        with self._lock:
            if self.alpr:
                attempt("fastalpr", detect)
            attempt("paddleocr", paddle)
            if self.easy:
                attempt("easyocr", easy)
        if self.token:
            attempt("platerecognizer", lambda: reads.extend(self._cloud(image)))
        return vote(reads, top_n)

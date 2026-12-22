"""General scene text: lettering painted or stuck on the truck."""
from __future__ import annotations

import numpy as np

from .engines import Candidate, Engines, Line, mean_confidence
from .images import upscale

MIN_CONFIDENCE = 0.3


def read_text(engines: Engines, image: np.ndarray, top_n: int = 5, language: str = "eng") -> list[Candidate]:
    scaled = upscale(image, 600)
    lines: list[Line] = []
    for mode in ("sparse", "block"):  # Tesseract's sparse mode misses lettering inside a frame
        lines = [
            line for line in engines.read(scaled, mode, language=language)
            if line.confidence >= MIN_CONFIDENCE and any(c.isalnum() for c in line.text)
        ]
        if lines:
            break
    if not lines:
        return []
    chars = [c for line in lines for c in line.chars]
    joined = " ".join(line.text for line in lines)[:100]
    found = [Candidate(joined, mean_confidence(chars), chars, lines[0].engine, lines[0].version)]
    for line in sorted(lines, key=lambda entry: entry.confidence, reverse=True):
        if line.text != joined:
            found.append(Candidate(line.text, line.confidence, line.chars, line.engine, line.version))
    return found[:top_n]

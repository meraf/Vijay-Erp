"""In-memory decoding, ROI handling and limits. Nothing here touches the disk."""
from __future__ import annotations

import io
import json
import math

import cv2
import numpy as np
from PIL import Image


class RequestError(Exception):
    def __init__(self, code: str, status: int = 400, params: dict | None = None):
        super().__init__(code)
        self.code, self.status, self.params = code, status, params or {}


Roi = tuple[float, float, float, float]


def decode_image(data: bytes, max_pixels: int) -> np.ndarray:
    """JPEG or PNG bytes to a BGR array. Dimensions are checked before pixels are decoded."""
    try:
        with Image.open(io.BytesIO(data)) as header:
            fmt, (width, height) = header.format, header.size
    except Exception as exc:  # Pillow raises several unrelated types for bad input
        raise RequestError("invalid_image") from exc
    if fmt not in ("JPEG", "PNG") or min(width, height) < 8:
        raise RequestError("invalid_image")
    if width * height > max_pixels:
        raise RequestError("too_large", 413)
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise RequestError("invalid_image")
    return image


def parse_roi(raw: str | None) -> Roi | None:
    """`{"x":0..1,"y":0..1,"w":0..1,"h":0..1}`, relative to the whole image."""
    if not raw:
        return None
    try:
        obj = json.loads(raw)
        if obj is None:
            return None
        x, y, w, h = (float(obj[k]) for k in ("x", "y", "w", "h"))
    except (ValueError, KeyError, TypeError) as exc:
        raise RequestError("invalid_roi") from exc
    if not all(map(math.isfinite, (x, y, w, h))) or not (0 <= x < 1 and 0 <= y < 1 and 0 < w <= 1 and 0 < h <= 1):
        raise RequestError("invalid_roi")
    return x, y, w, h


def crop(image: np.ndarray, roi: Roi | None) -> np.ndarray:
    """Same rounding and clamping as `cropBox` in the browser driver."""
    if roi is None:
        return image
    height, width = image.shape[:2]
    x = min(width - 1, int(roi[0] * width + 0.5))
    y = min(height - 1, int(roi[1] * height + 0.5))
    w = max(1, min(width - x, int(roi[2] * width + 0.5)))
    h = max(1, min(height - y, int(roi[3] * height + 0.5)))
    return image[y : y + h, x : x + w]


def to_gray(image: np.ndarray) -> np.ndarray:
    return image if image.ndim == 2 else cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)


def upscale(image: np.ndarray, min_height: int, max_factor: float = 4.0) -> np.ndarray:
    factor = min(max_factor, min_height / image.shape[0])
    if factor <= 1:
        return image
    return cv2.resize(image, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)

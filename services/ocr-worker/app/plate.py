"""Plate pipeline: locate plate-like regions, rectify them, read and rank."""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .engines import Candidate, Engines, Line, mean_confidence
from .images import to_gray, upscale

WHITELIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
MAX_WIDTH = 1600
CROP_HEIGHT = 120


@dataclass
class Region:
    quad: np.ndarray  # 4x2: top-left, top-right, bottom-right, bottom-left
    score: float
    box: tuple[int, int, int, int]


def order_points(points: np.ndarray) -> np.ndarray:
    pts = points.reshape(4, 2).astype(np.float32)
    total, diff = pts.sum(axis=1), pts[:, 1] - pts[:, 0]
    return np.array([pts[total.argmin()], pts[diff.argmin()], pts[total.argmax()], pts[diff.argmax()]], np.float32)


def rectify(gray: np.ndarray, quad: np.ndarray) -> np.ndarray:
    tl, tr, br, bl = quad
    width = max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl))
    height = max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr))
    out_w = max(1, int(round(width * CROP_HEIGHT / max(height, 1))))
    target = np.array([[0, 0], [out_w - 1, 0], [out_w - 1, CROP_HEIGHT - 1], [0, CROP_HEIGHT - 1]], np.float32)
    matrix = cv2.getPerspectiveTransform(quad, target)
    return cv2.warpPerspective(gray, matrix, (out_w, CROP_HEIGHT), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def clean_plate(crop: np.ndarray) -> np.ndarray:
    """Binary, dark characters on light, frame removed, white margin. Handles both plate polarities."""
    _, binary = cv2.threshold(cv2.GaussianBlur(crop, (3, 3), 0), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    if binary.mean() < 127:
        binary = cv2.bitwise_not(binary)
    ink = cv2.bitwise_not(binary)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(ink, 8)
    height, width = ink.shape
    for i in range(1, count):
        x, y, w, h, _area = stats[i]
        if x <= 1 or y <= 1 or x + w >= width - 1 or y + h >= height - 1:
            ink[labels == i] = 0
    return cv2.copyMakeBorder(cv2.bitwise_not(ink), 16, 16, 16, 16, cv2.BORDER_CONSTANT, value=255)


def count_characters(clean: np.ndarray) -> int:
    count, _, stats, _ = cv2.connectedComponentsWithStats(cv2.bitwise_not(clean), 8)
    height, width = clean.shape[0] - 32, clean.shape[1] - 32
    total = 0
    for i in range(1, count):
        _, _, w, h, _ = stats[i]
        if 0.22 * height <= h <= 0.95 * height and w <= 0.25 * width and 0.7 <= h / max(w, 1) <= 9:
            total += 1
    return total


def _masks(gray: np.ndarray):
    smooth = cv2.bilateralFilter(gray, 7, 50, 50)
    _, otsu = cv2.threshold(smooth, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    yield otsu  # light plate body
    yield cv2.bitwise_not(otsu)  # dark plate body
    yield cv2.morphologyEx(cv2.Canny(smooth, 60, 180), cv2.MORPH_CLOSE, np.ones((5, 17), np.uint8))
    rect = cv2.getStructuringElement(cv2.MORPH_RECT, (max(13, gray.shape[1] // 40) | 1, 5))
    for operation in (cv2.MORPH_BLACKHAT, cv2.MORPH_TOPHAT):  # dark-on-light, light-on-dark lettering
        strokes = cv2.morphologyEx(smooth, operation, rect)
        _, mask = cv2.threshold(strokes, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        yield cv2.dilate(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, rect), np.ones((3, 3), np.uint8), iterations=2)


def _overlap(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
    ix = max(0, min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]))
    inter = ix * iy
    return inter / (a[2] * a[3] + b[2] * b[3] - inter) if inter else 0.0


def find_regions(gray: np.ndarray, limit: int = 4) -> list[Region]:
    height, width = gray.shape
    area = height * width
    seen: list[tuple[int, int, int, int]] = []
    regions: list[Region] = []
    for mask in _masks(gray):
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:40]:
            _, (rw, rh), _ = cv2.minAreaRect(contour)
            long, short = max(rw, rh), min(rw, rh)
            if long < 60 or short < 16 or not 1.2 <= long / short <= 6.5 or not 0.003 * area <= rw * rh <= 0.95 * area:
                continue
            fill = cv2.contourArea(contour) / (rw * rh)
            box = cv2.boundingRect(contour)
            if fill < 0.45 or any(_overlap(box, other) > 0.8 for other in seen):
                continue
            seen.append(box)
            hull = cv2.convexHull(contour)
            approx = cv2.approxPolyDP(hull, 0.02 * cv2.arcLength(hull, True), True)
            quad = order_points(approx if len(approx) == 4 else cv2.boxPoints(cv2.minAreaRect(contour)))
            if np.linalg.norm(quad[1] - quad[0]) < np.linalg.norm(quad[3] - quad[0]):
                continue  # taller than wide
            characters = count_characters(clean_plate(rectify(gray, quad)))
            if characters >= 3:
                regions.append(Region(quad, min(characters, 10) + fill, box))
    regions.sort(key=lambda r: r.score, reverse=True)
    return regions[:limit]


def _join(lines: list[Line]) -> Candidate | None:
    """One- and two-line plates: join in reading order."""
    chars = [c for line in lines for c in line.chars]
    text = "".join(line.text for line in lines).replace(" ", "")
    if len(text) < 3:
        return None
    return Candidate(text[:100], mean_confidence(chars), chars, lines[0].engine, lines[0].version)


def plate_likeness(text: str) -> float:
    mixed = any(c.isalpha() for c in text) and any(c.isdigit() for c in text)
    return 1.0 if mixed and 5 <= len(text) <= 11 else 0.6


def read_plate(engines: Engines, image: np.ndarray, top_n: int = 5, language: str = "eng") -> list[Candidate]:
    gray = to_gray(image)
    if gray.shape[1] > MAX_WIDTH:
        gray = cv2.resize(gray, None, fx=MAX_WIDTH / gray.shape[1], fy=MAX_WIDTH / gray.shape[1], interpolation=cv2.INTER_AREA)
    height, width = gray.shape
    best: dict[str, Candidate] = {}

    def add(found: Candidate | None) -> None:
        if found and (found.text not in best or found.confidence > best[found.text].confidence):
            best[found.text] = found

    for region in find_regions(gray):
        clean = clean_plate(rectify(gray, region.quad))
        two_line = (clean.shape[1] - 32) / (clean.shape[0] - 32) < 2.4
        x, y, w, h = region.box
        found = _join(engines.read(clean, "block" if two_line else "line", WHITELIST))
        if found:
            found.bbox = (x / width, y / height, w / width, h / height)
        add(found)
    if not any(plate_likeness(c.text) == 1.0 for c in best.values()):
        # Localisation failed: the ROI may already be the plate itself.
        whole = upscale(gray, CROP_HEIGHT)
        for mode in ("block", "sparse"):
            lines = engines.read(whole, mode, WHITELIST)
            add(_join(lines))
            for line in lines:
                add(_join([line]))
    ranked = sorted(best.values(), key=lambda c: c.confidence * plate_likeness(c.text), reverse=True)
    return ranked[:top_n]

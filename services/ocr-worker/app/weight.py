"""Weight display: seven-segment / LED decoder in OpenCV, with general OCR as fallback."""
from __future__ import annotations

import re
from dataclasses import dataclass

import cv2
import numpy as np

from .engines import Candidate, Char, Engines, mean_confidence
from .images import to_gray, upscale

# Segment order a, b, c, d, e, f, g (bit 0 .. bit 6).
DIGITS = {0x3F: "0", 0x06: "1", 0x5B: "2", 0x4F: "3", 0x66: "4", 0x6D: "5", 0x7D: "6", 0x7C: "6",
          0x07: "7", 0x27: "7", 0x7F: "8", 0x6F: "9", 0x67: "9"}
# (bit, horizontal, u0, u1, v0, v1) as fractions of the digit cell.
SEGMENTS = [(0, True, .3, .7, 0, .2), (1, False, .65, 1, .18, .36), (2, False, .65, 1, .64, .82),
            (3, True, .3, .7, .8, 1), (4, False, 0, .35, .64, .82), (5, False, 0, .35, .18, .36),
            (6, True, .3, .7, .38, .62)]
ENGINE, VERSION = "seven-segment", "1"
CONFIDENT = 0.6


@dataclass
class Box:
    x0: int
    y0: int
    x1: int
    y1: int

    @property
    def w(self) -> int:
        return self.x1 - self.x0

    @property
    def h(self) -> int:
        return self.y1 - self.y0


def lit_mask(image: np.ndarray) -> np.ndarray:
    """255 where a segment is lit (coloured LEDs) or inked (white LEDs, LCD)."""
    if image.ndim == 3:
        hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
        coloured = ((hsv[:, :, 1] > 100) & (hsv[:, :, 2] > 140)).astype(np.uint8) * 255
        share = coloured.mean() / 255
        if 0.01 < share < 0.45:
            return coloured
    gray = cv2.GaussianBlur(to_gray(image), (3, 3), 0)
    if int(gray.max()) - int(gray.min()) < 60:
        return np.zeros_like(gray)
    _, mask = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    border = np.concatenate([mask[0], mask[-1], mask[:, 0], mask[:, -1]])
    return cv2.bitwise_not(mask) if border.mean() > 127 else mask


def components(mask: np.ndarray) -> list[tuple[Box, int, int]]:
    """(box, area, label) for every blob that is not noise or a bezel."""
    count, _, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    height, width = mask.shape
    min_area = max(6, int(height * width * 0.00005))
    found = []
    for i in range(1, count):
        x, y, w, h, area = (int(v) for v in stats[i])
        if area >= min_area and w < 0.9 * width and h < height:
            found.append((Box(x, y, x + w, y + h), area, i))
    return found


def digit_band(boxes: list[Box]) -> tuple[int, int]:
    """Vertical extent of the text line that contains the tallest blob."""
    tallest = max(boxes, key=lambda b: (b.h, b.w))
    top, bottom = tallest.y0, tallest.y1
    while True:
        # Reach over the middle gap of a "1" or "7": up to 30% of the line or 60% of the blob itself.
        reach = (bottom - top) * 0.3
        near = [b for b in boxes if max(b.y0 - bottom, top - b.y1, 0) <= max(reach, 0.6 * min(b.h, tallest.h))]
        new_top, new_bottom = min(b.y0 for b in near), max(b.y1 for b in near)
        if (new_top, new_bottom) == (top, bottom):
            return top, bottom
        top, bottom = new_top, new_bottom


def deslant(mask: np.ndarray) -> np.ndarray:
    """Shear slanted displays upright: pick the shear with the sharpest column profile."""
    height, width = mask.shape
    best, best_score = mask, float((mask.sum(axis=0, dtype=np.float64) ** 2).sum()) * 1.03
    for shear in (-0.1, -0.05, 0.05, 0.1, 0.15, 0.2):
        matrix = np.float32([[1, shear, -shear * height / 2], [0, 1, 0]])
        moved = cv2.warpAffine(mask, matrix, (width, height), flags=cv2.INTER_NEAREST)
        score = float((moved.sum(axis=0, dtype=np.float64) ** 2).sum())
        if score > best_score:
            best, best_score = moved, score
    return best


def merge_columns(boxes: list[Box], tolerance: int = 0) -> list[Box]:
    """Segments of one digit overlap or nearly touch horizontally; digits stand further apart."""
    merged: list[Box] = []
    for box in sorted(boxes, key=lambda b: b.x0):
        last = merged[-1] if merged else None
        if last and box.x0 <= last.x1 + tolerance:
            merged[-1] = Box(last.x0, min(last.y0, box.y0), max(last.x1, box.x1), max(last.y1, box.y1))
        else:
            merged.append(box)
    return merged


def classify(cell: np.ndarray) -> tuple[str | None, float]:
    height, width = cell.shape
    pattern, margins = 0, []
    for bit, horizontal, u0, u1, v0, v1 in SEGMENTS:
        part = cell[int(v0 * height) : max(int(v1 * height), int(v0 * height) + 1),
                    int(u0 * width) : max(int(u1 * width), int(u0 * width) + 1)]
        fill = float((part > 0).mean(axis=1 if horizontal else 0).max()) if part.size else 0.0
        if fill >= 0.5:
            pattern |= 1 << bit
        margins.append(min(1.0, abs(fill - 0.5) / 0.35))
    confidence = 0.99 * sum(margins) / len(margins)
    if pattern in DIGITS:
        return DIGITS[pattern], confidence
    near = {DIGITS[p] for p in DIGITS if bin(p ^ pattern).count("1") == 1}
    return (near.pop(), 0.4 * confidence) if len(near) == 1 else (None, 0.0)


def decode_display(image: np.ndarray) -> Candidate | None:
    frame = upscale(image, 200)
    mask = lit_mask(frame)
    blobs = components(mask)
    if not blobs:
        return None
    tallest = max(box.h for box, _, _ in blobs)
    kernel = np.ones((max(3, int(tallest * 0.12)) | 1, max(3, int(tallest * 0.06)) | 1), np.uint8)
    top, bottom = digit_band([b for b, _, _ in components(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel))] or [b for b, _, _ in blobs])
    height = bottom - top
    if height < 20:
        return None
    mask[: max(0, top - 2)] = 0
    mask[bottom + 2 :] = 0
    mask = deslant(mask)

    # Decimal points: small, roughly square, solid, at the bottom of the line. Take them out first.
    _, labels = cv2.connectedComponents(mask, connectivity=8)
    dots: list[float] = []
    for box, area, _ in components(mask):
        small = 0.04 * height <= min(box.w, box.h) and max(box.w, box.h) <= 0.22 * height
        if small and 0.6 <= box.w / box.h <= 1.7 and (box.y0 + box.y1) / 2 >= top + 0.8 * height and area >= 0.6 * box.w * box.h:
            dots.append((box.x0 + box.x1) / 2)
            region = labels[box.y0 : box.y1, box.x0 : box.x1]
            values = region[region > 0]
            if values.size:
                mask[labels == np.bincount(values).argmax()] = 0

    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    boxes = merge_columns([b for b, _, _ in components(closed) if b.y1 > top and b.y0 < bottom], max(2, int(height * 0.06)))
    digits = [b for b in boxes if b.h >= 0.6 * height]
    if not digits or len(digits) > 8 or any(b.w > 0.95 * height for b in digits):
        return None
    wide = [b.w for b in digits if b.w >= 0.3 * height]
    cell_width = max(wide) if wide else int(0.55 * height)

    chars: list[Char] = []
    for box in digits:
        if box.w < 0.3 * height:  # "1": only the two right-hand segments
            column = mask[top:bottom, box.x0 : box.x1] > 0
            half = column.shape[0] // 2
            fills = [float(part.mean(axis=0).max()) for part in (column[:half], column[half:])]
            if min(fills) < 0.45:
                return None
            chars.append(Char("1", min(0.97, sum(fills) / 2 + 0.15)))
            continue
        x0 = box.x1 - cell_width
        cell = mask[top:bottom, max(0, x0) : box.x1]
        if x0 < 0:
            cell = cv2.copyMakeBorder(cell, 0, 0, -x0, 0, cv2.BORDER_CONSTANT, value=0)
        digit, confidence = classify(cell)
        if digit is None:
            return None
        chars.append(Char(digit, confidence))

    text = "".join(c.char for c in chars)
    if len(dots) == 1:
        position = sum(1 for b in digits if (b.x0 + b.x1) / 2 < dots[0])
        if 0 < position < len(digits):
            text = f"{text[:position]}.{text[position:]}"
            chars.insert(position, Char(".", 0.95))
    elif len(dots) > 1:
        return None
    confidence = min(c.confidence for c in chars)
    text = re.sub(r"^0+(?=\d)", "", text)
    chars = chars[len(chars) - len(text) :]
    minus = [b for b in boxes if b.h < 0.25 * height and b.w >= 0.2 * height and b.x1 <= digits[0].x0
             and 0.3 <= ((b.y0 + b.y1) / 2 - top) / height <= 0.7]
    if minus:
        text, chars = f"-{text}", [Char("-", confidence), *chars]
    scale_x, scale_y = frame.shape[1], frame.shape[0]
    left, right = digits[0].x0, digits[-1].x1
    bbox = (left / scale_x, top / scale_y, (right - left) / scale_x, height / scale_y)
    return Candidate(text, confidence, chars, ENGINE, VERSION, bbox)


def read_weight(engines: Engines, image: np.ndarray, top_n: int = 5, language: str = "eng") -> list[Candidate]:
    decoded = decode_display(image)
    found = [decoded] if decoded else []
    if not decoded or decoded.confidence < CONFIDENT:
        gray = upscale(to_gray(image), 120)
        for line in engines.read(gray, "line", "0123456789."):
            match = re.search(r"\d+(?:\.\d+)?", line.text)
            if match and all(c.text != match.group() for c in found):
                chars = line.chars[match.start() : match.end()]
                found.append(Candidate(match.group(), mean_confidence(chars, line.confidence), chars, line.engine, line.version))
    found.sort(key=lambda c: c.confidence, reverse=True)
    return found[:top_n]

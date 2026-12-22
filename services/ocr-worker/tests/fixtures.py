"""Generated test images. `simulator_frame` mirrors services/device-gateway simulator/frame.ts."""
from __future__ import annotations

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT = {"0": "3E5149453E", "1": "00427F4000", "2": "4261514946", "3": "2141454B31", "4": "1814127F10",
        "5": "2745454539", "6": "3C4A494930", "7": "0171090503", "8": "3649494936", "9": "064949291E",
        "A": "7E1111117E", "B": "7F49494936", "H": "7F0808087F", "M": "7F020C027F"}
SEGMENTS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F]
# x, y, width, height for segments a..g
BARS = [(6, 0, 28, 6), (34, 6, 6, 28), (34, 40, 6, 28), (6, 68, 28, 6), (0, 40, 6, 28), (0, 6, 6, 28), (6, 34, 28, 6)]
DISPLAY_ROI = (170 / 640, 220 / 360, 300 / 640, 100 / 360)


def _rect(image, x, y, w, h, bgr):
    image[y : y + h, x : x + w] = bgr


def simulator_frame(camera: int, tick: int = 0) -> np.ndarray:
    image = np.full((360, 640, 3), 60, np.uint8)
    _rect(image, 100, 60, 440, 100, (255, 255, 255))
    for n, char in enumerate(f"MH12AB{1000 + camera}"):
        for col in range(5):
            bits = int(FONT[char][col * 2 : col * 2 + 2], 16)
            for row in range(7):
                if bits & (1 << row):
                    _rect(image, 125 + n * 40 + col * 6, 89 + row * 6, 6, 6, (0, 0, 0))
    _rect(image, 170, 220, 300, 100, (0, 0, 0))
    for n, digit in enumerate(str(18000 + camera * 250)):
        for s, (x, y, w, h) in enumerate(BARS):
            if SEGMENTS[int(digit)] & (1 << s):
                _rect(image, 190 + n * 55 + x, 233 + y, w, h, (40, 40, 255))
    _rect(image, (tick * 8) % 620, 340, 20, 10, (0, 200, 0))
    return image


def display(text: str, lit=(40, 40, 255), background=(0, 0, 0), gap: int = 0, slant: float = 0.0) -> np.ndarray:
    """A seven-segment display. `gap` shortens segments so they do not touch."""
    image = np.full((130, 60 + 60 * len(text.replace(".", "").replace("-", "")) + 40, 3), background, np.uint8)
    x0 = 30
    for char in text:
        if char == ".":
            _rect(image, x0 - 13, 96, 7, 7, lit)
            continue
        if char == "-":
            _rect(image, x0 + 6, 59, 28, 6, lit)
            x0 += 40
            continue
        for s, (x, y, w, h) in enumerate(BARS):
            if SEGMENTS[int(char)] & (1 << s):
                g = gap if w > h else 0
                v = gap if h > w else 0
                _rect(image, x0 + x + g, 30 + y + v, w - 2 * g, h - 2 * v, lit)
        x0 += 60
    if slant:
        matrix = np.float32([[1, -slant, slant * 65], [0, 1, 0]])
        image = cv2.warpAffine(image, matrix, (image.shape[1], image.shape[0]), flags=cv2.INTER_NEAREST, borderValue=background)
    return image


def plate(text: str, dark: bool = False) -> np.ndarray:
    """A plate on a grey truck body. `dark` gives light lettering on a dark plate."""
    paper, ink = ((25, 25, 25), (240, 240, 240)) if dark else ((240, 240, 240), (15, 15, 15))
    scene = Image.new("RGB", (900, 500), (115, 110, 105))
    draw = ImageDraw.Draw(scene)
    draw.rectangle((180, 180, 720, 310), fill=paper, outline=ink, width=4)
    font = ImageFont.load_default(size=78)
    draw.text((450, 245), text, font=font, fill=ink, anchor="mm")
    return cv2.cvtColor(np.array(scene), cv2.COLOR_RGB2BGR)


def encode(image: np.ndarray, ext: str = ".jpg") -> bytes:
    ok, buffer = cv2.imencode(ext, image)
    assert ok
    return buffer.tobytes()

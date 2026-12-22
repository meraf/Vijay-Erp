"""OCR engines: PaddleOCR (preferred, local models only) with Tesseract as fallback.

Both work in memory. Tesseract is run through stdin/stdout because wrapper
libraries such as pytesseract write the image to a temporary file.
"""
from __future__ import annotations

import logging
import os
import subprocess
import threading
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path

import cv2
import numpy as np

log = logging.getLogger("ocr-worker")


@dataclass
class Char:
    char: str
    confidence: float  # 0..1


@dataclass
class Line:
    text: str
    confidence: float
    chars: list[Char] = field(default_factory=list)
    x: float = 0.0
    y: float = 0.0
    engine: str = ""
    version: str = ""


@dataclass
class Candidate:
    text: str
    confidence: float
    chars: list[Char]
    engine: str
    version: str
    bbox: tuple[float, float, float, float] | None = None  # x, y, w, h in 0..1 of the image given
    sources: tuple[str, ...] = ()  # engines that read this text


def mean_confidence(chars: list[Char], default: float = 0.0) -> float:
    return sum(c.confidence for c in chars) / len(chars) if chars else default


def keep_allowed(line: Line, whitelist: str) -> Line:
    if not whitelist:
        return line
    chars = [Char(c.char.upper(), c.confidence) for c in line.chars if c.char.upper() in whitelist]
    text = "".join(ch for ch in line.text.upper() if ch in whitelist)
    return Line(text, mean_confidence(chars, line.confidence), chars, line.x, line.y, line.engine, line.version)


class _Hocr(HTMLParser):
    """Lines, words and per-character confidence (`hocr_char_boxes=1`) from Tesseract hOCR."""

    LINE_CLASSES = {"ocr_line", "ocr_header", "ocr_caption", "ocr_textfloat"}

    def __init__(self) -> None:
        super().__init__()
        self.lines: list[dict] = []
        self.stack: list[str] = []
        self.char_conf: float | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "span":
            return
        values = dict(attrs)
        cls = values.get("class") or ""
        props = {p.split()[0]: p.split()[1:] for p in (values.get("title") or "").split(";") if p.split()}
        self.stack.append(cls)
        if cls in self.LINE_CLASSES:
            box = props.get("bbox", ["0", "0"])
            self.lines.append({"x": float(box[0]), "y": float(box[1]), "words": []})
        elif cls == "ocrx_word" and self.lines:
            conf = float(props.get("x_wconf", ["0"])[0]) / 100
            self.lines[-1]["words"].append({"text": "", "conf": conf, "chars": []})
        elif cls == "ocrx_cinfo" and "x_conf" in props:
            self.char_conf = float(props["x_conf"][0]) / 100

    def handle_endtag(self, tag: str) -> None:
        if tag == "span" and self.stack and self.stack.pop() == "ocrx_cinfo":
            self.char_conf = None

    def handle_data(self, data: str) -> None:
        text = data.strip()
        if not text or not self.stack or not self.lines or not self.lines[-1]["words"]:
            return
        word = self.lines[-1]["words"][-1]
        if self.stack[-1] == "ocrx_cinfo" and self.char_conf is not None:
            word["chars"] += [Char(c, self.char_conf) for c in text]
            word["text"] += text
        elif self.stack[-1] == "ocrx_word":
            word["chars"] += [Char(c, word["conf"]) for c in text]
            word["text"] += text


def parse_hocr(hocr: str, version: str = "") -> list[Line]:
    parser = _Hocr()
    parser.feed(hocr)
    lines: list[Line] = []
    for raw in parser.lines:
        words = [w for w in raw["words"] if w["text"]]
        chars = [c for w in words for c in w["chars"]]
        if chars:
            text = " ".join(w["text"] for w in words)
            lines.append(Line(text, mean_confidence(chars), chars, raw["x"], raw["y"], "tesseract", version))
    return lines


class TesseractEngine:
    name = "tesseract"
    PSM = {"line": "7", "block": "6", "sparse": "11"}

    def __init__(self, command: str = "tesseract", timeout: float = 8.0) -> None:
        self.command, self.timeout = command, timeout
        out = self._run([command, "--version"]).decode()
        self.version = out.split()[1].lstrip("v")
        langs = self._run([command, "--list-langs"]).decode().splitlines()[1:]
        self.languages = {line.strip() for line in langs}

    def _run(self, args: list[str], data: bytes | None = None) -> bytes:
        return subprocess.run(args, input=data, capture_output=True, check=True, timeout=self.timeout).stdout

    def read(self, image: np.ndarray, mode: str, whitelist: str = "", language: str = "eng") -> list[Line]:
        gray = image if image.ndim == 2 else cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        ok, buffer = cv2.imencode(".pgm", gray)
        if not ok:
            return []
        args = [self.command, "stdin", "stdout", "-l", language if language in self.languages else "eng"]
        args += ["--psm", self.PSM[mode], "--dpi", "150", "-c", "hocr_char_boxes=1"]
        if whitelist:
            args += ["-c", f"tessedit_char_whitelist={whitelist}"]
        hocr = self._run([*args, "hocr"], buffer.tobytes()).decode("utf-8", "replace")
        return [keep_allowed(line, whitelist) for line in parse_hocr(hocr, self.version)]


def ctc_characters(matrix: np.ndarray, charset: list[str]) -> list[Char]:
    """Greedy CTC decode of a (time, classes) probability matrix; class 0 is the blank."""
    best = matrix.argmax(axis=1)
    chars: list[Char] = []
    previous = -1
    for step, index in enumerate(best):
        if index != 0 and index != previous:
            chars.append(Char(charset[index], float(matrix[step, index])))
        previous = index
    return chars


class CharCapture:
    """Wraps PaddleOCR's CTC decoder to keep the per-character probabilities it discards."""

    def __init__(self, decode) -> None:
        self.decode = decode
        self.chars: dict[tuple[str, float], list[Char]] = {}

    def __call__(self, preds, *args, **kwargs):
        result = self.decode(preds, *args, **kwargs)
        matrix = preds[-1] if isinstance(preds, (tuple, list)) else preds
        matrix = np.asarray(matrix.numpy() if hasattr(matrix, "numpy") else matrix)
        for row, (text, score) in zip(matrix, result):
            self.chars[(text, float(score))] = ctc_characters(row, self.decode.character)
        return result

    def lookup(self, text: str, score: float) -> list[Char]:
        return self.chars.get((text, float(score))) or [Char(c, float(score)) for c in text if not c.isspace()]


class PaddleEngine:
    name = "paddleocr"
    MODEL_DIRS = ("det", "rec", "cls")

    @classmethod
    def models_present(cls, root: Path) -> bool:
        return all((root / d / f).is_file() for d in cls.MODEL_DIRS for f in ("inference.pdmodel", "inference.pdiparams"))

    def __init__(self, root: Path) -> None:
        # PaddleOCR downloads any model it cannot find, so refuse to start it without all of them.
        if not self.models_present(root):
            raise RuntimeError(f"PaddleOCR models not found in {root}")
        os.environ.setdefault("NO_ALBUMENTATIONS_UPDATE", "1")  # it calls PyPI on import
        import paddleocr

        self.version = paddleocr.__version__
        self._ocr = paddleocr.PaddleOCR(
            lang="en", use_angle_cls=False, show_log=False,
            det_model_dir=str(root / "det"), rec_model_dir=str(root / "rec"), cls_model_dir=str(root / "cls"),
        )
        self._capture = CharCapture(self._ocr.text_recognizer.postprocess_op)
        self._ocr.text_recognizer.postprocess_op = self._capture
        self._lock = threading.Lock()  # Paddle predictors are not thread-safe

    def read(self, image: np.ndarray, mode: str, whitelist: str = "", language: str = "eng") -> list[Line]:
        bgr = image if image.ndim == 3 else cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
        with self._lock:
            self._capture.chars.clear()
            if mode == "line":
                found = self._ocr.ocr(bgr, det=False, cls=False)
                items = [(None, pair) for pair in (found[0] or [])] if found else []
            else:
                found = self._ocr.ocr(bgr, cls=False)
                items = [(box, pair) for box, pair in (found[0] or [])] if found else []
            lines = []
            for box, (text, score) in items:
                if not text.strip():
                    continue
                x, y = (min(p[0] for p in box), min(p[1] for p in box)) if box is not None else (0.0, 0.0)
                chars = self._capture.lookup(text, score)
                lines.append(Line(text, float(score), chars, float(x), float(y), self.name, self.version))
        lines.sort(key=lambda line: (line.y, line.x))
        return [kept for kept in (keep_allowed(line, whitelist) for line in lines) if kept.text]


class Engines:
    """Primary engine with fallback when it fails or finds nothing."""

    def __init__(self, primary, fallback=None) -> None:
        self.primary, self.fallback = primary, fallback

    @property
    def name(self) -> str:
        return self.primary.name

    @property
    def version(self) -> str:
        return self.primary.version

    def read(self, image: np.ndarray, mode: str, whitelist: str = "", language: str = "eng") -> list[Line]:
        chain = [self.primary] + ([self.fallback] if self.fallback else [])
        if language != "eng" and self.fallback:
            chain = [self.fallback]  # only Tesseract has the other scripts installed
        failure: Exception | None = None
        answered = False
        for engine in chain:
            try:
                lines = [line for line in engine.read(image, mode, whitelist, language) if line.text]
            except Exception as exc:  # one engine failing must not lose the reading
                log.warning("%s failed: %s", engine.name, type(exc).__name__)
                failure = exc
                continue
            answered = True
            if lines:
                return lines
        if failure and not answered:
            raise failure
        return []


def build_engines(engine: str, models_dir: Path) -> Engines:
    tesseract = TesseractEngine()
    if engine == "tesseract":
        return Engines(tesseract)
    try:
        return Engines(PaddleEngine(models_dir), tesseract)
    except Exception as exc:
        if engine == "paddle":
            raise
        log.warning("PaddleOCR unavailable (%s); using Tesseract", exc)
        return Engines(tesseract)

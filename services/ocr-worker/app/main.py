"""Plant-LAN OCR service. `uvicorn app.main:create_app --factory`."""
from __future__ import annotations

import hmac
import json
import logging
import threading

from fastapi import FastAPI, File, Form, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.formparsers import MultiPartParser

from .config import Settings, load_settings
from .engines import Candidate, Engines, build_engines
from .ensemble import Ensemble
from .images import RequestError, crop, decode_image, parse_roi
from .plate import read_plate
from .security import Gate
from .text import read_text
from .weight import read_weight

log = logging.getLogger("ocr-worker")
PIPELINES = {"plate": read_plate, "weight": read_weight, "text": read_text}
LANGUAGES = ("eng", "hin", "amh")
MAX_CANDIDATES = 20


def parse_hints(raw: str | None) -> tuple[int, str]:
    try:
        hints = json.loads(raw) if raw else {}
        top_n = max(1, min(MAX_CANDIDATES, int(hints.get("topN", 5))))
        language = hints.get("language", "eng")
    except (ValueError, TypeError, AttributeError) as exc:
        raise RequestError("invalid_hints") from exc
    return top_n, language if language in LANGUAGES else "eng"


def serialise(candidate: Candidate, roi) -> dict:
    out = {
        "text": candidate.text[:100],
        "confidence": round(min(1.0, max(0.0, candidate.confidence)), 4),
        "characters": [{"char": c.char, "confidence": round(min(1.0, max(0.0, c.confidence)), 4)} for c in candidate.chars[:100]],
    }
    if candidate.sources:
        out["sources"] = list(candidate.sources)
    if candidate.bbox:
        x, y, w, h = candidate.bbox
        rx, ry, rw, rh = roi or (0.0, 0.0, 1.0, 1.0)
        rw, rh = min(rw, 1 - rx), min(rh, 1 - ry)
        out["bbox"] = {"x": round(rx + x * rw, 4), "y": round(ry + y * rh, 4), "w": round(w * rw, 4), "h": round(h * rh, 4)}
    return out


def error(status: int, code: str, params: dict | None = None) -> JSONResponse:
    return JSONResponse({"ok": False, "error": {"code": code, "params": params or {}}}, status_code=status)


def create_app(settings: Settings | None = None, engines: Engines | None = None) -> FastAPI:
    settings = settings or load_settings()
    ensemble = Ensemble(settings.models_dir) if engines is None else None
    engines = engines or build_engines(settings.engine, settings.models_dir)
    # Starlette spools large uploads to a temporary file; keep every accepted upload in memory.
    MultiPartParser.spool_max_size = settings.max_upload_bytes + 1
    slots = threading.BoundedSemaphore(settings.max_concurrent)
    app = FastAPI(title="Rebar ERP OCR worker", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(Gate, settings=settings)

    @app.exception_handler(RequestError)
    def on_request_error(_: Request, exc: RequestError) -> JSONResponse:
        return error(exc.status, exc.code, exc.params)

    @app.exception_handler(RequestValidationError)
    def on_validation_error(_: Request, __: RequestValidationError) -> JSONResponse:
        return error(422, "invalid_request")

    @app.get("/health")
    def health(authorization: str | None = Header(None)) -> dict:
        # Open for container health checks. A caller that sends a token learns whether it is the right one.
        auth = "none"
        if authorization is not None:
            expected = f"Bearer {settings.token}".encode()
            auth = "ok" if hmac.compare_digest(authorization.encode(), expected) else "rejected"
        return {"ok": True, "engine": engines.name, "engineVersion": engines.version, "auth": auth}

    @app.post("/v1/read")
    @app.post("/read")  # path used by the ERP's worker driver
    def read(
        kind: str = Form(...),
        image: UploadFile | None = File(None),
        file: UploadFile | None = File(None),  # field name used by the ERP's worker driver
        roi: str | None = Form(None),
        hints: str | None = Form(None),
    ):
        upload = image or file
        if upload is None:
            raise RequestError("invalid_request", 422)
        pipeline = PIPELINES.get(kind)
        if pipeline is None:
            raise RequestError("invalid_kind")
        region = parse_roi(roi)
        top_n, language = parse_hints(hints)
        frame = crop(decode_image(upload.file.read(), settings.max_pixels), region)
        if not slots.acquire(timeout=15):
            raise RequestError("busy", 503)
        try:
            run = ensemble.read if kind == "plate" and ensemble and ensemble.available else pipeline
            found = run(engines, frame, top_n=top_n, language=language)
        except Exception as exc:
            log.error("read failed: %s", type(exc).__name__)
            return error(500, "read_failed")
        finally:
            slots.release()
        best = found[0] if found else None
        return {
            "engine": best.engine if best else engines.name,
            "engineVersion": best.version if best else engines.version,
            "candidates": [serialise(c, region) for c in found[:MAX_CANDIDATES]],
        }

    return app

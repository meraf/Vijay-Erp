from __future__ import annotations

import shutil

import pytest

from app.engines import Engines, TesseractEngine


@pytest.fixture(scope="session")
def engines() -> Engines:
    """Real Tesseract. PaddleOCR is not exercised here because its models are not in the repository."""
    if not shutil.which("tesseract"):
        pytest.fail("The tesseract command is required for these tests")
    return Engines(TesseractEngine())

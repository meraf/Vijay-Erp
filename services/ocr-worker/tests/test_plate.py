import numpy as np
import pytest

from app.plate import find_regions, plate_likeness, read_plate
from app.images import to_gray
from app.text import read_text
from fixtures import plate


@pytest.mark.parametrize("dark", [False, True])
def test_localises_both_polarities(dark):
    regions = find_regions(to_gray(plate("MH12AB1234", dark)))
    assert regions
    x, y, w, h = regions[0].box
    assert abs(x - 180) < 30 and abs(y - 180) < 30 and abs(w - 541) < 60 and abs(h - 131) < 40


@pytest.mark.parametrize("text,dark", [("MH12AB1234", False), ("KA05MJ4821", True)])
def test_reads_plate(engines, text, dark):
    found = read_plate(engines, plate(text, dark), top_n=3)
    assert 0 < len(found) <= 3
    # O and 0 look alike; the ERP's positional plate patterns settle them.
    assert found[0].text.replace("O", "0") == text.replace("O", "0")
    assert found[0].chars and all(0 <= c.confidence <= 1 for c in found[0].chars)


def test_blank_image_gives_nothing(engines):
    assert read_plate(engines, np.full((300, 500, 3), 128, np.uint8)) == []


def test_plate_likeness():
    assert plate_likeness("MH12AB1234") > plate_likeness("STOP")


def test_reads_scene_text(engines):
    found = read_text(engines, plate("VIJAY STEEL"))
    assert found and "VIJAY" in found[0].text.upper()

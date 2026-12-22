import numpy as np
import pytest

from app.images import crop
from app.weight import decode_display, read_weight
from fixtures import DISPLAY_ROI, display, simulator_frame


@pytest.mark.parametrize("camera", [1, 2, 3, 4])
@pytest.mark.parametrize("roi", [DISPLAY_ROI, None])
def test_simulator_frames(camera, roi):
    found = decode_display(crop(simulator_frame(camera), roi))
    assert found and found.text == str(18000 + camera * 250)
    assert found.confidence >= 0.8
    assert [c.char for c in found.chars] == list(found.text)


@pytest.mark.parametrize("value", ["1234567", "890", "111", "444", "777", "1000", "1111.1", "100.00", "31415", "12.5", "0.75", "23456.8", "-120"])
def test_values(value):
    found = decode_display(display(value))
    assert found and found.text == value


@pytest.mark.parametrize(
    "options",
    [
        {"gap": 2},
        {"slant": 0.1},
        {"lit": (255, 255, 255)},
        {"lit": (20, 30, 20), "background": (150, 185, 165)},  # LCD: dark digits on light
    ],
)
def test_display_styles(options):
    found = decode_display(display("24680", **options))
    assert found and found.text == "24680"


def test_separated_segments_of_narrow_digits():
    found = decode_display(display("1717", gap=3))
    assert found and found.text == "1717"


def test_blank_display_gives_nothing(engines):
    blank = np.zeros((100, 300, 3), np.uint8)
    assert decode_display(blank) is None
    assert read_weight(engines, blank) == []

import numpy as np
import pytest

from app.engines import CharCapture, Engines, Line, PaddleEngine, ctc_characters, parse_hocr

CHARSET = ["blank", "A", "B"]
MATRIX = np.array([[0.1, 0.9, 0.0], [0.2, 0.8, 0.0], [0.9, 0.1, 0.0], [0.3, 0.0, 0.7]])


def test_ctc_characters_keep_their_own_probability():
    chars = ctc_characters(MATRIX, CHARSET)
    assert [(c.char, c.confidence) for c in chars] == [("A", 0.9), ("B", 0.7)]


def test_capture_wraps_the_decoder():
    class Decoder:
        character = CHARSET

        def __call__(self, preds):
            return [("AB", 0.8)]

    capture = CharCapture(Decoder())
    assert capture(MATRIX[None]) == [("AB", 0.8)]
    assert [c.confidence for c in capture.lookup("AB", 0.8)] == [0.9, 0.7]


def test_parse_hocr_character_boxes():
    hocr = (
        "<span class='ocr_line' title='bbox 5 6 90 40'><span class='ocrx_word' title='bbox 5 6 90 40; x_wconf 80'>"
        "<span class='ocrx_cinfo' title='x_bboxes 1 1 2 2; x_conf 99'>K</span>\n"
        "<span class='ocrx_cinfo' title='x_bboxes 2 1 3 2; x_conf 50'>A</span></span></span>"
    )
    [line] = parse_hocr(hocr, "5")
    assert line.text == "KA" and [c.confidence for c in line.chars] == [0.99, 0.5]


class Fake:
    version = "1"

    def __init__(self, name, result):
        self.name, self.result = name, result

    def read(self, *_):
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


@pytest.mark.parametrize("primary", [RuntimeError("x"), []])
def test_fallback_after_failure_or_nothing(primary):
    engines = Engines(Fake("a", primary), Fake("b", [Line("OK", 0.9)]))
    assert engines.read(MATRIX, "line")[0].text == "OK"


def test_failure_without_fallback_is_raised():
    with pytest.raises(RuntimeError):
        Engines(Fake("a", RuntimeError("x"))).read(MATRIX, "line")


def test_paddle_never_starts_without_local_models(tmp_path):
    assert not PaddleEngine.models_present(tmp_path)
    with pytest.raises(RuntimeError):
        PaddleEngine(tmp_path)

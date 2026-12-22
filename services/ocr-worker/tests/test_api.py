import json
import tempfile

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from fixtures import DISPLAY_ROI, encode, simulator_frame

TOKEN = "test-token-0123456789"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
ROI = json.dumps(dict(zip("xywh", DISPLAY_ROI)))


@pytest.fixture(scope="module")
def client(engines):
    settings = Settings(token=TOKEN, max_upload_bytes=200_000, cors_origins=("https://erp.example",))
    return TestClient(create_app(settings, engines))


def post(client, path="/v1/read", field="image", data=None, content=None, headers=AUTH):
    content = content if content is not None else encode(simulator_frame(1))
    form = {"kind": "weight", "roi": ROI, **(data or {})}
    return client.post(path, headers=headers, data=form, files={field: ("frame.jpg", content, "image/jpeg")})


def test_health_needs_no_token(client):
    assert client.get("/health").json()["ok"] is True


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer wrong"}, {"Authorization": TOKEN}])
def test_auth(client, headers):
    response = post(client, headers=headers)
    assert response.status_code == 401 and response.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize("path,field", [("/v1/read", "image"), ("/read", "file")])
def test_read_shape(client, path, field):
    body = post(client, path, field).json()
    assert body["engine"] == "seven-segment" and body["engineVersion"] == "1"
    best = body["candidates"][0]
    assert best["text"] == "18250" and 0 <= best["confidence"] <= 1
    assert len(best["characters"]) == 5
    assert 0.25 < best["bbox"]["x"] < 0.4 and 0.6 < best["bbox"]["y"] < 0.72


def test_size_limit(client):
    response = post(client, content=b"\xff" * 300_000)
    assert response.status_code == 413 and response.json()["error"]["code"] == "too_large"


def test_size_limit_without_content_length(client):
    chunks = (b"x" * 100_000 for _ in range(4))
    response = client.post("/v1/read", headers=AUTH, content=chunks)
    assert response.status_code == 413


@pytest.mark.parametrize(
    "options,code",
    [
        ({"content": b"not an image"}, "invalid_image"),
        ({"data": {"kind": "face"}}, "invalid_kind"),
        ({"data": {"roi": '{"x":2,"y":0,"w":1,"h":1}'}}, "invalid_roi"),
        ({"data": {"roi": "nonsense"}}, "invalid_roi"),
        ({"data": {"hints": "[1]"}}, "invalid_hints"),
    ],
)
def test_bad_input(client, options, code):
    assert post(client, **options).json()["error"]["code"] == code


def test_no_file_is_written(client, monkeypatch):
    def refuse(*_args, **_kwargs):
        raise AssertionError("an upload was written to disk")

    monkeypatch.setattr(tempfile.SpooledTemporaryFile, "rollover", refuse)
    big = encode(simulator_frame(1), ".bmp")[:10]  # header only, then padding below the limit
    assert post(client, content=big + b"0" * 150_000).status_code == 400
    assert post(client).status_code == 200


def test_cors_only_for_configured_origin(client):
    preflight = {"Origin": "https://erp.example", "Access-Control-Request-Private-Network": "true"}
    allowed = client.options("/v1/read", headers=preflight)
    assert allowed.status_code == 204 and allowed.headers["access-control-allow-private-network"] == "true"
    other = client.options("/v1/read", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in other.headers


def test_token_is_required():
    with pytest.raises(ValueError):
        Settings(token="")


def test_health_says_whether_the_sent_token_is_right():
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.engines import build_engines
    from app.main import create_app

    token = "health-token-0123456789"
    client = TestClient(create_app(Settings(token=token), build_engines("tesseract", Settings(token=token).models_dir)))
    assert client.get("/health").json()["auth"] == "none"
    assert client.get("/health", headers={"Authorization": f"Bearer {token}"}).json()["auth"] == "ok"
    assert client.get("/health", headers={"Authorization": "Bearer wrong"}).json()["auth"] == "rejected"

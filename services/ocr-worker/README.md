# OCR worker

Plant-LAN service that reads number plates, weight displays and truck lettering.
It is used only with a plant server; Vercel deployments use `OCR_DRIVER=browser`.

## Run

```sh
docker build -t rebar-ocr .
docker run -d --restart unless-stopped --read-only --tmpfs /tmp -p 8090:8090 \
  -e OCR_WORKER_TOKEN=<random, 16+ characters> rebar-ocr
curl http://localhost:8090/health
```

The image build downloads the PaddleOCR models and needs internet once. The running
service makes no outbound calls and writes no image to disk.

Then set in the ERP:

```
OCR_DRIVER=worker
OCR_WORKER_URL=http://<worker-host>:8090
OCR_WORKER_TOKEN=<same token>
OCR_WORKER_ACCESS=server
```

`server` (recommended) keeps the token on the ERP server. `browser` calls the worker
directly; then also set `OCR_CORS_ORIGINS=https://erp.example` on the worker, and note
that an HTTPS ERP page needs the worker behind HTTPS too.

## Settings (environment)

| Name | Default | Meaning |
| --- | --- | --- |
| `OCR_WORKER_TOKEN` | required | Bearer token, 16+ characters |
| `OCR_ENGINE` | `auto` | `auto` (PaddleOCR, else Tesseract), `paddle`, `tesseract` |
| `OCR_MODELS_DIR` | `/models` | `det/`, `rec/`, `cls/` PaddleOCR models |
| `OCR_MAX_UPLOAD_BYTES` | 8388608 | Request size limit |
| `OCR_MAX_PIXELS` | 25000000 | Image dimension limit |
| `OCR_MAX_CONCURRENT` | 2 | Reads processed at once |
| `OCR_CORS_ORIGINS` | empty | Comma-separated origins for direct browser access |

## API

`GET /health` (no token needed) returns `{ok, engine, engineVersion, auth}`; `auth` is `none`,
`ok` or `rejected` for the token sent with the call. Plant install: `docs/OCR_WORKER.md`.

`POST /v1/read` (alias `/read`), `Authorization: Bearer <token>`, multipart:

- `image` (alias `file`): JPEG or PNG
- `kind`: `plate`, `weight` or `text`
- `roi` (optional): `{"x":0.1,"y":0.2,"w":0.5,"h":0.3}`, fractions of the image
- `hints` (optional): `{"topN":5,"language":"eng"}`; `hin` and `amh` apply to `text`

Response (the browser driver's shape, plus `characters` and `bbox`):

```json
{"engine":"seven-segment","engineVersion":"1",
 "candidates":[{"text":"18250","confidence":0.98,"characters":[{"char":"1","confidence":0.97}],
   "bbox":{"x":0.29,"y":0.64,"w":0.4,"h":0.2}}]}
```

Errors: `{ok:false, error:{code, params}}` with `unauthorized` 401, `too_large` 413,
`invalid_image` / `invalid_kind` / `invalid_roi` / `invalid_hints` 400,
`invalid_request` 422, `busy` 503, `read_failed` 500.

## Accuracy notes

- Draw the ROI tightly around the weight display. The decoder handles one line of
  up to 8 digits, a decimal point and a minus sign.
- A display the decoder cannot read confidently also goes to general OCR.
- Per-character confidence comes from the recogniser itself. The ERP still asks the
  operator to confirm anything under its threshold.

## Develop

Needs Python 3.11 and the `tesseract` command.

```sh
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest
OCR_WORKER_TOKEN=dev-token-0123456789 uvicorn app.main:create_app --factory --port 8090
```

## Plate ensemble (FastALPR, PaddleOCR, EasyOCR, Plate Recognizer)

Plate reads run every available engine and vote. To start on a plant PC, from the repository root:

    OCR_WORKER_TOKEN=<16+ chars> PLATE_RECOGNIZER_TOKEN=<token> OCR_CORS_ORIGINS=https://<your-erp> \
      docker compose -f services/ocr-worker/compose.yml up -d --build

Then set on the ERP: `OCR_DRIVER=worker`, `OCR_WORKER_ACCESS=browser`, `OCR_WORKER_URL=http://localhost:8090`,
`OCR_WORKER_TOKEN=<same token>`. `localhost` works only in a browser on the PC that runs the worker.
Plate Recognizer is optional and sends the photo to its cloud; `PLATE_RECOGNIZER_REGIONS=in,et` can narrow regions.

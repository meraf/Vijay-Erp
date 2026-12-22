# OCR worker on the plant server

For the plant-server phase only; Vercel keeps `OCR_DRIVER=browser`. API and limits: `services/ocr-worker/README.md`.
Needs an x86_64 machine with Docker.

## Install

1. Make a token: `openssl rand -hex 24`.
2. From the repository root: `OCR_WORKER_TOKEN=<token> docker compose -f services/ocr-worker/compose.yml up -d --build`
3. Check: `curl -H "Authorization: Bearer <token>" http://<server>:8090/health` must show `"auth":"ok"`.
4. In the ERP environment set `OCR_DRIVER=worker`, `OCR_WORKER_URL=http://<server>:8090`,
   `OCR_WORKER_TOKEN=<token>`, `OCR_WORKER_ACCESS=server`, and restart the ERP.
5. Sign in as administrator, open Administration > OCR Lab: status must be "Ready".

Do not expose port 8090 to the internet.

## Server without internet

The image build downloads the models, so build it on a connected machine and carry it over:

```sh
docker build -t rebar-ocr services/ocr-worker
docker save rebar-ocr | gzip > rebar-ocr.tar.gz
# on the plant server
gunzip -c rebar-ocr.tar.gz | docker load
OCR_WORKER_TOKEN=<token> docker compose -f services/ocr-worker/compose.yml up -d --no-build
```

Without Docker: Python 3.11 and Tesseract, `pip install -r requirements.txt`, then
`python -m app.fetch_models <folder>` on a connected machine, copy the folder, and start with
`OCR_MODELS_DIR=<folder> uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8090`.

## Access modes

- `server` (recommended): the workstation calls the ERP, the ERP calls the worker. The token stays on the server.
- `browser`: the workstation calls the worker itself. Signed-in users with `ocr.read` receive the token, so use it
  only on a trusted LAN. Set `OCR_CORS_ORIGINS` to the ERP's origin. An HTTPS ERP page cannot call an HTTP
  worker: put the worker behind HTTPS.

## Calibration

- Fix each camera so it cannot move. The plate or display should fill as much of the frame as possible.
- Weight display: camera straight on, no reflections, digits fully lit, no other digits in view.
- Plates: clean plate, light from the side, no headlamp glare; add an IR or flood lamp for night work.
- Take at least 20 real photos per camera, day and night, read each in OCR Lab and note the misreads
  before trusting a camera. Operators must still confirm what is read.

## When it fails

| OCR Lab shows | Action |
| --- | --- |
| Not set up | Set `OCR_WORKER_URL`, restart the ERP |
| Not reachable | `docker compose ... logs ocr-worker`; check address and firewall |
| Wrong access token | Use the same `OCR_WORKER_TOKEN` on both sides, restart both |
| Engine `tesseract` although PaddleOCR is expected | Models are missing; rebuild the image |

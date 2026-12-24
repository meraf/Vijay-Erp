# Plant server on Linux (Ubuntu 24.04 or Debian 13)

## Sizing
Estimate per truck: 4 cameras x 2 weighings x about 0.5 MB, so about 4 MB of photos. Measure your own cameras and adjust.

| Trucks per day | Photos per year | Server | Data disk |
|---|---|---|---|
| up to 30 | 45 GB | 4 cores, 8 GB | 500 GB SSD |
| up to 100 | 150 GB | 6 cores, 16 GB | 1 TB SSD |
| up to 300 | 450 GB | 8 cores, 32 GB | 2 TB SSD |

**Backups are full copies.** The default retention keeps up to 23 of them, so lower `BACKUP_KEEP_*` or use a much larger second disk. A backup also needs free working space of about 3 times the data. Copy backups off site and store `BACKUP_PASSPHRASE` away from the server.

**Power:** use a UPS (1 kVA or more) for server, switch and cameras, with automatic shutdown (`nut`). Enable "power on after power loss" in the BIOS.

## Certificate (LAN)
Give the server a fixed IP and point `erp.plant.lan` at it. Replace the name and IP below:

    mkdir -p deploy/certs
    openssl req -x509 -newkey rsa:2048 -nodes -days 825 -keyout deploy/certs/lan.key -out deploy/certs/lan.crt \
      -subj "/CN=erp.plant.lan" -addext "subjectAltName=DNS:erp.plant.lan,IP:192.168.1.10"

Install `lan.crt` as a trusted certificate on **every** phone and PC. Without this the offline app does not work.

## Docker (recommended)

    cp .env.server.example .env    # fill the empty values
    docker compose up -d --build
    docker compose ps              # app must be "healthy"

Open `https://erp.plant.lan/setup` and enter `SETUP_TOKEN`. Pairing token for the gateway: `docker compose logs device-gateway`.
If `BACKUP_HOST_DIR` is set, first run `sudo chown 1000:1000 <folder>`.

Restore drill (use an empty test database, never the live one):

    docker compose exec db createdb -U rebar rebar_restore
    docker compose run --rm -e RESTORE_DATABASE_URL=postgres://rebar:PASSWORD@db:5432/rebar_restore \
      -e RESTORE_STORAGE_DIR=/work/restore --entrypoint node backup scripts/restore.mjs /backups/FILE.rbk

Update: unpack the new code, then `docker compose up -d --build`.

## Public domain (Let's Encrypt)
Needs a public DNS name and port 80 open. Set `PUBLIC_BASE_URL`, replace `ERP_DOMAIN` in `deploy/nginx/letsencrypt.conf`. Start once with `NGINX_CONF=lan.conf`, then:

    docker compose run --rm certbot certonly --webroot -w /var/www/acme -d ERP_DOMAIN -m you@example.com --agree-tos

Set `NGINX_CONF=letsencrypt.conf` and run `docker compose up -d`. Renew weekly from cron:
`docker compose run --rm certbot renew && docker compose exec nginx nginx -s reload`
The gateway still uses `lan.crt`, so keep that certificate trusted on the weighbridge PCs.

## Without Docker (systemd)
1. Install Node 26, PostgreSQL, nginx, ffmpeg and tar. Create user `rebar`, the code in `/opt/rebar-erp`, and the storage and backup folders owned by it.
2. Copy `.env.server.example` to `/etc/rebar-erp/erp.env`, and to `/opt/rebar-erp/.env` (used by migrate, build and sync).
3. As `rebar`: `npm install && npm run db:migrate && BUILD_TARGET=server npm run build && node scripts/prepare-standalone.mjs`
4. `gateway.env`: `GATEWAY_HOST=0.0.0.0`, `GATEWAY_ORIGINS`, `GATEWAY_TLS_CERT`, `GATEWAY_TLS_KEY`, `GATEWAY_DATA_DIR`. Run `npm install` in `services/device-gateway`.
5. OCR (needs Python 3.11): in `services/ocr-worker` create `.venv`, `pip install -r requirements.txt`, then `python -m app.fetch_models /var/lib/rebar-erp/models`. `ocr.env`: `OCR_WORKER_TOKEN`, `OCR_MODELS_DIR`. Install the `tesseract-ocr` packages listed in its Dockerfile.
6. `cp deploy/systemd/*.service /etc/systemd/system/ && systemctl enable --now rebar-app rebar-gateway rebar-ocr`
7. Use `deploy/nginx/lan.conf` with `app:3000` changed to `127.0.0.1:3000` and the certificate paths changed.
8. Nightly backup: `sudo cp deploy/systemd/rebar-backup.* /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now rebar-backup.timer` (details in `BACKUPS.md`).

`rebar-sync.service` is optional: the app already runs the sync worker.

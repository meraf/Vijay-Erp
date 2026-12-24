# Plant server on Windows 10/11 or Server 2022

Sizing, disks, backups and UPS: see `DEPLOY_SERVER_LINUX.md`. On Windows use the UPS vendor's shutdown software.
Docker Desktop cannot do camera LAN discovery, so install natively as below.

1. Install Node 26, PostgreSQL 17 (add its `bin` to PATH), NSSM and Python 3.11.
2. Unpack to `C:\rebar-erp`. Copy `.env.server.example` to `.env`; set `STORAGE_LOCAL_DIR=C:/rebar-data/storage` and `BACKUP_DIR=D:/rebar-backups`, and create both.
3. In PowerShell:

       npm install
       npm run db:migrate
       $env:BUILD_TARGET='server'; npm run build; node scripts/prepare-standalone.mjs

4. Create `gateway.env` (`GATEWAY_HOST=0.0.0.0`, `GATEWAY_ORIGINS`, `GATEWAY_TLS_CERT`, `GATEWAY_TLS_KEY`) and run `npm install` in `services\device-gateway`.
5. OCR: in `services\ocr-worker` create `.venv`, `pip install -r requirements.txt`, `python -m app.fetch_models C:\rebar-erp\models`. Set `$env:OCR_WORKER_TOKEN` (same as `.env`) before the next step.
6. As Administrator: `deploy\windows\install-services.ps1`, then `deploy\windows\firewall.ps1`.
7. HTTPS: run nginx for Windows with `deploy\nginx\lan.conf`, changing `app:3000` to `127.0.0.1:3000` and the certificate paths. Create the certificate as in the Linux guide.
8. Nightly backup, as Administrator: `deploy\windows\schedule-backup.ps1` (details in `BACKUPS.md`). Add the PostgreSQL `bin` folder to the system PATH first.

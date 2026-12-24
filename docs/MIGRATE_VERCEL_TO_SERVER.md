# Moving from Vercel to the plant server

The script copies the hosted database and files to the plant server and proves the copy before you switch. Users can read, but not save, while it runs.

## Before the day
1. Install the plant server (`DEPLOY_SERVER_LINUX.md` or `DEPLOY_SERVER_WINDOWS.md`) with **the same code version** as Vercel. Do not start the app yet.
2. Deploy that version to Vercel first if it is older: maintenance mode needs it.
3. Create a new, empty database. Do not run migrations or the seed on it.
4. Install `postgresql-client` of at least the hosted PostgreSQL major version.
5. Write `migrate.env` (keep it private, delete it afterwards):

```
SOURCE_DATABASE_URL=   # hosted, direct (not pooled) connection
TARGET_DATABASE_URL=   # the empty plant database
TO_STORAGE_LOCAL_DIR=/var/lib/rebar-erp/storage
BLOB_READ_WRITE_TOKEN= # for --from-storage vercel-blob
# for --from-storage s3: FROM_S3_BUCKET, S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE
```
6. Copy `APP_SECRET` (and `CERT_SIGNING_PRIVATE_KEY` if set) into the plant environment.
7. Ask every device to send its offline entries.

## Run
```
node --env-file=migrate.env scripts/migrate-from-vercel.mjs --from-storage vercel-blob --check
node --env-file=migrate.env scripts/migrate-from-vercel.mjs --from-storage vercel-blob
```
Docker: run the same commands in the tools image, with the storage volume mounted: `docker compose run --rm --env-from-file migrate.env -v rebar-erp_storage:/data/storage backup node scripts/migrate-from-vercel.mjs ...` (set `TO_STORAGE_LOCAL_DIR=/data/storage`; check the volume name with `docker volume ls`).

Steps: preflight (tools, migration parity, empty target); maintenance mode on; wait 65 s; dump and restore of schema `public`; compare migrations, row counts, sequences and the newest audit entry; copy every file with SHA-256 verification; check that each file referenced in the database exists; confirm the hosted data did not change meanwhile.

The report is written to `.data/migration/`. If anything fails, maintenance mode is switched off again and nothing on Vercel is changed. Use a new empty database for the next attempt. If the script is interrupted (Ctrl+C, power cut), switch maintenance off yourself with `--maintenance off`.

## Switch over
Follow the checklist in the report. In short: same `APP_SECRET`, storage folder owned by the service user, health check, open an old PDF and certificate, move the domain used in certificate QR codes, repoint devices and gateway, first backup.

## Roll back
1. Stop the plant app.
2. `node --env-file=migrate.env scripts/migrate-from-vercel.mjs --maintenance off`
3. Point the domain and devices back to Vercel.

Entries made on the plant server after switch-over are not on Vercel and must be re-entered. Keep the hosted database and files for two weeks.

# Deploy on Vercel

## Set up
1. Create a PostgreSQL database (Neon or Supabase) and import the repository into Vercel. Node 26.x comes from `package.json`.
2. Connect a **Public** Blob store (Storage tab; the app uploads with public access and serves files only through its own checked address), which sets `BLOB_READ_WRITE_TOKEN`. Without it every photo and attachment upload fails; or set `STORAGE_DRIVER=s3` with the `S3_*` variables.
3. Set the variables below, then deploy.

| Variable | Value |
|---|---|
| `BUILD_TARGET` | `vercel` |
| `APP_ROLE` | `standalone`, or `cloud` when a plant server syncs to it |
| `DATABASE_URL` | the **pooled** connection string (Neon `-pooler` host; Supabase port 6543) |
| `DATABASE_PREPARE` | `false` (required by transaction poolers) |
| `APP_SECRET` | 32+ random characters; use the same value when you move to the plant server |
| `PUBLIC_BASE_URL` | the public address (printed in QR codes) |
| `CERT_SIGNING_PRIVATE_KEY` | certificate signing key; keep a copy, the server needs the same one |
| `SETUP_TOKEN` | protects the first-run `/setup` page |
| `CRON_SECRET` | 16+ characters, for the daily cleanup job |
| `RUN_MIGRATIONS_ON_BUILD` | `true` for Production (a failed migration stops the deploy) |
| `OCR_DRIVER` | `browser` |

Use a separate database for Preview, or leave `RUN_MIGRATIONS_ON_BUILD` unset there (previews then skip migrations).

**Region:** `vercel.json` uses `iad1`. Change `regions` to the one nearest your **database** (for example `fra1`), not only your users.

## Needs the plant side
| Feature | Runs in |
|---|---|
| IP cameras, fingerprint terminals | browser or `services/device-gateway` on the LAN |
| OCR worker | `services/ocr-worker`; Vercel uses browser OCR |
| Sync worker | the plant server (no background workers on Vercel) |
| `pg_dump` backup and restore | a trusted machine: `npm run backup` (the provider's snapshots are extra) |

## Limits
- The disk is read-only apart from `/tmp`.
- Request and response bodies are limited to about 4.5 MB. Photos are compressed to 3.5 MB or less; export very large reports with a shorter date range.
- API functions stop after 60 s.

## After deploying
1. Build log has no `vercel-prepare: WARNING` or `failed` lines.
2. Open `/setup`, create the administrator, then sign in.
3. Upload a weighbridge photo, download a PDF and an Excel report, and scan a certificate QR code.
4. Switch through English, Hindi, Amharic and Oromiffa.
5. Check the cron job under Project Settings, and run one backup and restore drill.

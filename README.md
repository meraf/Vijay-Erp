# Vijay Rebar ERP

Production ERP for a reinforcing-steel (rebar) plant: inventory (raw, scrap, finished), weighbridge with four cameras, OCR and per-truck PDF, batches and traceability, quality with signed QR certificates, attendance and payroll, users, roles and audit, offline-first PWA and head-office sync. Languages: English, Hindi, Amharic, Oromiffa.

## Install
Requires Node 20 or newer and PostgreSQL 16 (not needed just to look at the UI).
```bash
npm install          # also copies the Noto fonts to assets/fonts (npm run fonts)
cp .env.example .env # then edit it
npm run db:migrate   # needs DATABASE_URL; npm run db:status shows what is applied
```

## Run
```bash
npm run dev          # http://localhost:3000 redirects to /en; also /hi /am /om
npm run build && npm start
```
`predev`, `prebuild`, `pretest` and `pretypecheck` first run `npm run registries` (collect module convention files into `src/generated`) and `npm run i18n:build` (merge `messages/` into `src/i18n/generated`). Both outputs are generated and git-ignored.

In development the UI kit gallery is at `/en/dev/ui` (also `/hi`, `/am`, `/om`). It returns 404 in production.

## Checks
```bash
npx tsc --noEmit     # types
npm test             # vitest (set PG_TEST_URL to run the database tests)
npm run lint         # ESLint, including "no literal text in JSX"
npm run i18n:check   # four languages: same keys, valid ICU, same placeholders, real translations
npm run build
```

## Environment
Everything is read in `src/config/env.ts`; `.env.example` lists every variable with a comment. The ones that decide where the app runs:

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Use `DATABASE_PREPARE=false` behind a transaction pooler |
| `APP_SECRET` | Signing secret, 32 characters or more |
| `PUBLIC_BASE_URL` | Address in links and QR codes |
| `APP_ROLE` | `standalone`, `site` or `cloud` |
| `BUILD_TARGET` | `vercel` or `server` |
| `STORAGE_DRIVER` | `local`, `s3` or `vercel-blob` |
| `OCR_DRIVER` | `browser` or `worker` |
| `NEXT_PUBLIC_DEVICE_GATEWAY_URL` | Cameras and fingerprint terminals on the plant LAN |

## Vercel
Set `BUILD_TARGET=vercel`, `DATABASE_URL` (a hosted PostgreSQL; add `DATABASE_PREPARE=false` for a pooler), `APP_SECRET`, `PUBLIC_BASE_URL`, and `BLOB_READ_WRITE_TOKEN` for photo and PDF storage. Functions are stateless with a read-only disk, so nothing is written outside `/tmp`. Request bodies are limited to about 4.5 MB: the browser JPEG-encodes photos to 3.5 MB or less. Vercel cannot reach the plant LAN, so cameras, fingerprint terminals and OCR run in the browser or in `services/*` on site. Apply migrations with `npm run db:migrate` from a trusted machine (or `AUTO_MIGRATE=true`).

## Plant server
Set `BUILD_TARGET=server`, then `npm run build` produces `.next/standalone`. Run `npm start` (or `node .next/standalone/server.js` after copying `.next/static` and `public` beside it) behind a reverse proxy with HTTPS. Use a local PostgreSQL, `STORAGE_DRIVER=local` with `STORAGE_LOCAL_DIR` on a backed-up disk, and the OCR worker and device gateway on the LAN (`OCR_DRIVER=worker`). For head-office sync set `APP_ROLE=site`, `SYNC_ENABLED=true` and the `SYNC_*` variables. Backups: `npm run backup` and `npm run restore -- <file> --dry-run` (needs `pg_dump`, `pg_restore` and `tar` on the PATH).

## Documentation
`docs/ARCHITECTURE.md` (stack, adapters, deployment modes, registries), `docs/CONVENTIONS.md` (how to add a module or screen), `docs/i18n-glossary.md` (the words every translation uses), `docs/i18n-review-needed.md` (terms for a native speaker to check), `docs/CODEBASE_MAP.md` and `docs/CHAPTER_LOG.md` (what exists and what is left).

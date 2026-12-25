# Vijay Rebar ERP

Production ERP for a reinforcing-steel (rebar) plant: inventory (raw, scrap, finished), weighbridge with four cameras, OCR and per-truck PDF, batches and traceability, quality with signed QR certificates, attendance and payroll, users, roles and audit, offline-first PWA and head-office sync. Languages: English, Hindi, Amharic, Oromiffa.

## Install
Requires Node 26 (the version pinned in package.json, used by Vercel) and PostgreSQL 16 (not needed just to look at the UI).
```bash
npm install          # also copies the Noto fonts to assets/fonts (npm run fonts)
cp .env.example .env # then edit it
npm run db:migrate   # needs DATABASE_URL; npm run db:status shows what is applied
```

## First run: roles, first administrator, sign-in
```bash
npm run db:migrate   # creates the tables
npm run db:seed      # registers every permission and the ten system roles with their default grants (safe to repeat)
npm run dev          # open http://localhost:3000/en/setup
```
1. `/en/setup` creates the first administrator (only while no user exists). On a public deployment set `SETUP_TOKEN` first; the page then asks for it.
2. Sign in at `/en/login`. You are sent to your role's landing page (admin, manager and supervisor: `/dashboard`; store keeper: `/inventory/stock`; gate operator: `/weighbridge`; and so on). Pages that are not built yet are never used as a landing page.
3. Create other users and give them roles (`users.manage`). Re-run `npm run db:seed` after an upgrade to pick up new permissions; it never removes grants an administrator added.

Check the permission gate with any account: `GET /api/auth/session` returns who you are and what you may do; `GET /api/auth/check?permission=users.manage` answers 200 for an administrator and 403 for a user without it; `GET /api/health` is the public liveness probe.

### Session cleanup
`GET` or `POST /api/auth/cleanup` removes expired sessions, finished rate-limit windows and stored idempotent answers older than 180 days. It needs `CRON_SECRET` (16 characters or more) and the header `Authorization: Bearer <CRON_SECRET>` (or `X-Cron-Secret`); without the variable it always answers 401. `vercel.json` schedules it daily at 03:00 UTC on Vercel (Vercel sends the secret itself). On a plant server call it from cron: `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/auth/cleanup`.

### Offline work and sign-in
`AuthProvider` (in the root layout) tells the offline outbox who is signed in. Unsent work belongs to the person who made it and is sent only when they are signed in. Signing out with unsent work asks for confirmation; the work stays on the device. In client components use `useSessionUser()`, `useCan('inventory.receive')` and `<PermissionGate permission="...">` from `@/modules/auth/client`; these only hide controls, the server always checks again.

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
npm test             # vitest; database tests run when PG_TEST_URL points to a migrated test database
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
Set `BUILD_TARGET=vercel`, `DATABASE_URL` (a hosted PostgreSQL; add `DATABASE_PREPARE=false` for a pooler), `APP_SECRET`, `PUBLIC_BASE_URL`, and `BLOB_READ_WRITE_TOKEN` for photo and PDF storage. Functions are stateless with a read-only disk, so nothing is written outside `/tmp`. Request bodies are limited to about 4.5 MB: the browser JPEG-encodes photos to 3.5 MB or less. Vercel cannot reach the plant LAN, so cameras, fingerprint terminals and OCR run in the browser or in `services/*` on site. Apply migrations with `npm run db:migrate` from a trusted machine (or `RUN_MIGRATIONS_ON_BUILD=true`). Full guide: `docs/DEPLOY_VERCEL.md`.

## Plant server
Set `BUILD_TARGET=server`, then `npm run build` produces `.next/standalone`. Run `npm start` (or `node .next/standalone/server.js` after copying `.next/static` and `public` beside it) behind a reverse proxy with HTTPS. Use a local PostgreSQL, `STORAGE_DRIVER=local` with `STORAGE_LOCAL_DIR` on a backed-up disk, and the OCR worker and device gateway on the LAN (`OCR_DRIVER=worker`). For head-office sync set `APP_ROLE=site`, `SYNC_ENABLED=true` and the `SYNC_*` variables. Backups: `npm run backup` and `npm run restore -- <file> --dry-run` (needs `pg_dump`, `pg_restore` and `tar` on the PATH).

## Documentation
`docs/ARCHITECTURE.md` (stack, adapters, deployment modes, registries), `docs/CONVENTIONS.md` (how to add a module or screen), `docs/i18n-glossary.md` (the words every translation uses), `docs/i18n-review-needed.md` (terms for a native speaker to check), `docs/CODEBASE_MAP.md` and `docs/CHAPTER_LOG.md` (what exists and what is left).

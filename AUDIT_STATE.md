# Audit state (step 74, 2026-12-25)
Verdict: NOT READY (not verified). Dependencies could not be installed here (npm registry unreachable).

## Checks
- NOT RUN: typecheck, lint, test, build, i18n:check, Docker build, database, migration --check.
- PASS (substitute scripts): translation keys and ICU argument names match in en/hi/am/om; relative and @/ import paths in src and scripts resolve (generated folders skipped; export names not checked); `node --check` on scripts/*.mjs.
- Read: vercel.json, Dockerfile, docker-compose.yml, .dockerignore, NGINX configs, sync push/pull/status routes, cron cleanup guard.

## Fixed
- IssueScreen summed stock quantities with floats; now uses decimal.js. Not yet compiled.

## Open
- GET /api/sync/status needs no sign-in; on a site server with sync on it shows pending count and last sync time.
- Dockerfile uses `npm install`; `npm ci` would make server builds repeatable.
- From step 71: notification preferences, shortcut overlay, first-login tour, help additions; PARTIAL entries in CHAPTER_LOG not re-verified; no browser walk-through.
- Not reviewed: authz route by route, rate limits, N+1, indexes, bundle size, accessibility, KNOWN_LIMITATIONS content.

RESUME POINT: `npm install && npm run typecheck && npm run lint && npm test && npm run build`; fix failures; then walk the weighbridge flow in a browser.

---

# Step 73 (runtime verification, 2026-12-25)
The build sandbox had no network, no node_modules and no PostgreSQL: `next build`, `next start` and journeys (a)-(l) were NOT run.
Done: static checks (AUDIT_MATRIX.md, no app defect found); added the runtime gate `.github/workflows/runtime-audit.yml` and `scripts/journeys.mjs`.
Still open: run the workflow and fix what it reports. Journeys (b)-(g) and (i) are covered only at service level by the database tests; (f) camera simulator/OCR, (g) ADMS simulator, (h) browser network cut are not scripted. Phase 3 traceability is still open.
RESUME POINT: push these files, run "Runtime audit" in GitHub Actions, start the next chat with its log.

# Step 72 (static session)
Done: static role matrix (scripts/audit-roles.mjs -> AUDIT_ROLES.md), /sync guard, camera write permissions, role test.
Not run: tsc, vitest, i18n:check, browser. Phase 3 traceability not done.
RESUME POINT: run `npm ci && npm run typecheck && npx vitest run src/modules/auth/role-audit.test.ts`, then Phase 3 starting with weighbridge (proposal 3.2) in AUDIT_MATRIX.md.

# Audit state (step 71, 2026-12-25)
Phase 2 (database integrity): done, see AUDIT_MATRIX.md.

## Step 71 fixes
- `GET /api/employees/[id]` failed for an employee with a photo (`files.storage_key` does not exist; the column is `key`).
- Migration 1704: TRUNCATE guards on record tables; `stock_count_lines.batch_key` NOT NULL.
- `src/db/schema/cameras.ts`: unique constraint names now match the database.
- New `src/db/schema.db.test.ts` keeps these checks.
Files: README.md, db/migrations/1704_integrity_truncate_guards.sql, src/db/schema.db.test.ts, src/db/schema/cameras.ts, src/modules/attendance/server/lookups.ts, docs.

# Step 70
Phase 0 (orientation): done. CHAPTER_LOG has no separate heading for some original chapters (1-3, 8, 9, 15); not audited chapter by chapter.
Phase 1 (build integrity): done, see AUDIT_MATRIX.md.

## Fixes
- Cut-off run: package-lock, i18n script, sync config, tests, migration 1703 (stable seed ids).
- Resume run: no screen could start a truck visit, `/weighbridge` (operator home) did not exist, no link led to the gate capture pages, vehicle search hit a missing page. All fixed.

## Still open (unfinished work, from CHAPTER_LOG)
- Notification preferences, shortcut overlay, first-login tour, remaining help additions (steps 68/69).
- Older PARTIAL entries in CHAPTER_LOG have not been re-verified feature by feature.
- Not checked: clicking through forms in a real browser, most `[id]` pages, Vercel deploy, cameras, fingerprint terminals, OCR worker, gateway install.

RESUME POINT: next audit phase = walk each module's workflow in a browser against its PARTIAL entries, weighbridge first (open, arrival, departure, review, close, print).

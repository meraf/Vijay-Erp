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

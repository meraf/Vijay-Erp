# Audit matrix (2026-12-25)
| Check | Result |
|---|---|
| npm ci | pass |
| typecheck | pass |
| lint | pass, 2 warnings |
| i18n:check | pass |
| unit tests (`npm test`) | pass (database tests skip without the variables below) |
| `*.db.test.ts` with PG_TEST_URL | 91/91 pass (before the screen fixes, which changed no database code) |
| two-database sync test (SYNC_TEST_SITE_URL, SYNC_TEST_HQ_URL) | 8/8 pass |
| build, default | pass |
| build, BUILD_TARGET=server | pass (before the screen fixes) |
| signed-in GET of static pages, 4 languages | pass; redirects for login/setup and 404 for /dev/ui are expected |
| signed-in GET of static API routes | no 5xx except /api/sync/pull 503 (no sync secret configured) |
| open a truck visit as weighbridge operator | 201; gate and detail pages return 200 |
| capture, close, print in a browser; hardware | not tested |

## Phase 2: database integrity (2026-12-25, PostgreSQL 16, Node 22)
| Check | Result |
|---|---|
| db:migrate from an empty database, 26 files, no number collisions | pass |
| db:seed run twice (row counts unchanged) | pass |
| db:demo | pass |
| Drizzle schema (28 tables) against the database: columns, types, nullability, unique names, FKs, enums | pass after fixes. The other tables have no Drizzle schema; the SQL migrations are the source of truth |
| Raw SQL statements prepared against the database | 1 wrong column found and fixed. Statements assembled at run time (about 50) cannot be checked this way |
| Audit, stock ledger, batch events, evidence, certificate, QC version, punch, payroll lock, weighbridge triggers | refused update/delete with real statements (weighbridge passes and events: covered by tests or by the TRUNCATE check only) |
| TRUNCATE of record tables | was possible for row-guarded tables; fixed by 1704 |
| Sync capture triggers attached to every synced table, roll back with the write | pass |
| `npm test` with PG_TEST_URL, TEST_DATABASE_URL, SYNC_TEST_* (`--no-file-parallelism`) | 131 files, 1139 tests pass |
| tsc --noEmit, i18n:check, eslint on changed files | pass |

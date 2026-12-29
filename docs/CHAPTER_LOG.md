# Chapter log

## Chapter 4: offline-first client (PARTIAL)
Found: Chapters 1-3 are only foundation libraries and SQL. No Next.js app, UI kit, i18n setup, `apiRoute`, `apiFetch`, auth or master data API.

Done: IndexedDB layer, outbox, file queue, image compression, reference cache, connectivity, hooks, `/api/health`, `/api/sync/status`, `offline` and `sync` messages (4 languages), tests.

Not verified: `next build`, lint, anything in a real browser. Hooks and routes are typechecked; routes are unit tested by calling them.

RESUME POINT (after Chapter 1 exists): next file = `src/modules/offline/components/save-state-badge.tsx`
1. `src/modules/offline/components/save-state-badge.tsx`: badge over `useSaveState`
2. `src/modules/offline/components/sync-status-chip.tsx`: connection, pending, failed, popover
3. `src/modules/offline/header.ts`: registers the chip
4. `src/modules/offline/components/outbox-view.tsx`: lists, progress, retry, edit, discard, export, storage, clear cache, sign-in banner
5. `src/app/[locale]/(app)/sync/outbox/page.tsx`: hosts the outbox view
6. `src/app/[locale]/(public)/offline/page.tsx`: navigation fallback
7. `src/app/sw.ts` + `next.config.ts`: Serwist caching rules, off in `next dev` by env flag
8. `src/app/manifest.webmanifest/route.ts` + `public/icons/*`: manifest and maskable icons
9. `src/modules/offline/components/install-prompt.tsx`: install button and iOS steps
10. `src/modules/offline/components/update-toast.tsx`: new version, reload
11. `messages/{en,hi,am,om}/pwa.json`: text for 6-10

## Chapter 5: PDF, print and Excel engine (PARTIAL)
Still on unfinished Chapters 1-3 (no app, UI kit, `apiRoute`, auth, settings or company profile).

Done: fonts, script-aware text, layout components, 1 or 2 copies, self-test document and `npm run pdf:selftest`, document storage with migration 0500, Excel, CSV and report PDF, QR and hash helpers, `pdf` and `reports` messages (4 languages), tests.

Verified: typecheck, tests, migrations on PostgreSQL 16, rendered pages inspected by eye. Not verified: `next build`, lint, a physical printer, a Vercel deployment.

RESUME POINT (after Chapters 1-3 exist): next file = `src/modules/print/components/print-dialog.tsx`
1. `src/modules/print/components/print-dialog.tsx`: language, 1 or 2 copies, paper, preview, print, download, share
2. `src/modules/print/components/print-button.tsx` and `src/modules/print/client/index.ts`
3. `src/app/api/print/audit/route.ts`: record each print through `apiRoute`
4. `src/app/api/system/pdf-selftest/route.ts` and `src/app/[locale]/(app)/system/pdf-selftest/page.tsx` (permission `system.diagnostics`)
5. `src/modules/reports/components/report-viewer.tsx` (+ saved filter presets) and `src/app/api/reports/[reportId]/route.ts`
6. `src/modules/print/nav.ts`, `permissions.ts` (`print.use`, `reports.view`, `reports.export`, `system.diagnostics`), `settings.ts` (paper, margins, copy names)
7. `messages/{en,hi,am,om}/print.json`: dialog text

## Chapter 6: Inventory (PARTIAL: ledger engine, counts, alerts, reports, permissions, translations)
Done: migration 0600, schema, `postStockMovement` and the rest of the server exports, dispatch guard, stock counts, low-stock alerts, five reports, permissions, 3 namespaces x 4 languages, 59 tests (45 pure, 14 on PostgreSQL). Chapters 1 and 2 (Next.js app, `apiRoute`, UI kit) are not in the project, so nothing that needs them was built.
RESUME POINT (after Chapters 1-2 exist): next file = `src/app/api/inventory/movements/route.ts`
1. `src/app/api/inventory/**/route.ts` through `apiRoute`: stock, movements (list, detail, post for receive/dispatch/adjust), reverse, lots, counts (create/start/record/submit/reopen/approve/cancel), alert rules; pass `actor.can` from the session, one `withTx` per request, `clientMutationId` from `X-Client-Mutation-Id`
2. `src/modules/inventory/components/*` and pages under `src/app/[locale]/(app)/inventory/`: stock overview, item ledger (running balance), receive, dispatch, adjustments, counts (fast grid, blind mode, variance review), alerts, movement detail (audit trail, reversal); all with `useOfflineMutation`
3. `src/modules/inventory/nav.ts` (Operations group), `settings.ts` (the 4 settings keys above), `dashboard.ts` (stock by type, low-stock count), `search.ts` (items, lots, movements)
4. Screen strings: append keys to `messages/*/inventory.json` and `stock_counts.json` in all four languages
5. Seed `stock_alert_rules` default row from the alerts screen; link notification `/inventory/stock?item=<id>` must exist

## Chapter 7: Batches and traceability (PARTIAL: engine, labels, trace, guard, reports, permissions, translations)
Done: migration 0700, schema, status state machine, create/update batch, issue to batch (+ reversal), output with bundles (+ reversal), label PDFs and ZPL, backward and forward trace with tree and flow builders, dispatch guard and dispatch follow-up, five reports, settings load/save, search and dashboard data, permissions, 3 namespaces x 4 languages, numbering context tokens. Chapters 1 and 2 (Next.js app, `apiRoute`, UI kit) are not in the project, so nothing that needs them was built.
Verified: the 43 pure tests in `batches.test.ts` run and pass (with a local stand-in for `vitest` and `decimal.js`; the packages could not be installed offline); every import in the new files resolves to a real export. NOT run: `tsc`, lint, `vitest` itself, `labels.test.tsx`, `batches.db.test.ts` (no PostgreSQL available), `next build`. Run them first after unzipping.
RESUME POINT (after Chapters 1-2 exist): next file = `src/app/api/batches/route.ts`
1. `src/app/api/batches/**/route.ts` through `apiRoute`: list/create, detail, status change (`batches.status_override` via `actor.can`), update details, issue (+ reverse), output (+ reverse), labels (PDF, ZPL, mark printed), trace (batch, lot, weighbridge report), scan lookup via `parseLabelCode` + `getBatchByNumber`; one `withTx` per request, `clientMutationId` from `X-Client-Mutation-Id`
2. Screens under `src/app/[locale]/(app)/batches/`: register, batch detail (status history, consumptions, outputs, bundles), issue to production (FIFO suggestion, live availability), output (bundle generator and manual list), traceability (scan or type a number, expandable tree from `buildBatchTree`/`buildLotTree`, SVG from `buildBatchFlow`, print/export), labels dialog (PrintDialog for PDF, ZPL download with `labels.zplNote`); use `useOfflineMutation`
3. Convention files: `nav.ts` (Production: Batches, Issue to production, Output, Traceability), `settings.ts` (the 5 setting keys, schema `batchSettingsSchema`), `dashboard.ts` (`getTodayOutput`, `getHeldBatches`), `search.ts` (`searchBatches`)
4. Screen strings: append keys to `messages/*/batches.json`, `labels.json`, `trace.json` in all four languages
5. Wherever dispatch is posted (dispatch screen, Chapter 11): call `assertDispatchable` before and `afterDispatch` after, in the same transaction

## Chapter 10 (partial)
Migration, schema, plate and sanity-check libraries with tests. Server, API, drivers, worker, UI, translations pending.

## Chapter 11: Weighbridge capture and close (PARTIAL: data model, rules, services, translations; no screens or routes yet)
Done: migration 1100, schema `weighbridge.ts`, pure rules (net weight, status machine, plate pairing, flags with override rules, allocation tolerance, required pictures, settings, input schemas, console step machine, stock plan), services (open, record pass, verify/correct, override, cancel, details, close with stock posting, listings, on-site board, plate match, detail/report data, today summary, search data, settings load/save, vehicles and drivers), `afterCloseHooks`, permissions, 2 namespaces x 4 languages, tests.
Why partial: the attached codebase holds the libraries and SQL of Chapters 1-10 but no Next.js app, no `apiRoute`, no UI kit, no `next-intl` setup, no auth, no `useCameraManager`/`captureAll`, no `OcrVerifyCard` and no Chapter 10 server. The gate console, API routes and convention files need those, so they are listed below instead of being built on guesses.
Verified (PostgreSQL 16, `PG_TEST_URL`): `npx tsc --noEmit` clean; 43 pure tests, 44 message tests, 17 database tests (buy and sell end to end, finished product against released batches, offline replay exactly once, camera failure, flags and overrides, frozen records) all pass; migration 1100 applies after 0001-1000 with `npm run db:migrate`. Full suite: all pass except `batches/labels.test.tsx` (label height 298 vs 425 pt), which failed before this chapter and was not touched. No `lint` or `build` script exists in this codebase yet, so neither was run.
RESUME POINT (after Chapters 1-4, 9 and 10 exist): next file = `src/app/api/weighbridge/transactions/route.ts`
1. `src/app/api/weighbridge/**/route.ts` through `apiRoute`, one `withTx` per request, `clientMutationId` from `X-Client-Mutation-Id`: transactions (GET `listTransactions`, POST `openTransaction`), `[id]` (GET `getTransaction`, PATCH `updateDetails`), `[id]/passes` (POST `recordPass`), `passes/[passId]/verify` (POST `verifyPass`), `[id]/override` (POST `overrideFlags`), `[id]/cancel`, `[id]/close` (POST `closeTransaction`), `on-site` (GET `listOnSite`), `match` (GET `matchOnSite`), `summary` (GET `getTodaySummary`), `vehicles`, `drivers`, `settings`. Map `WeighbridgeError` to the error envelope with `{ code, params }`; the HTTP status is `error.status`
2. Gate console `src/app/[locale]/(app)/weighbridge/` (stepper from `deriveStep`, four camera tiles, one Capture button using `captureAll`, upload evidence, OCR, `OcrVerifyCard` per reading, manual weight dialog, review with `formulaOf`, allocations editor, close), on-site board, transactions list, transaction detail (use `getTransaction`), vehicles, drivers, cancel dialog, today strip (`getTodaySummary`), `SaveStateBadge`
3. Convention files: `nav.ts` (Operations: Gate console, On site, Transactions, Vehicles; labels in `weighbridge.nav.*`), `settings.ts` (the 9 settings of `weighbridgeSettingsSchema`; labels in `weighbridge.settings.*`), `dashboard.ts` (`getTodaySummary`; labels in `weighbridge.dashboard.*`), `search.ts` (`searchWeighbridge`; group labels in `weighbridge.search.*`)
4. Offline: register the Chapter 4 mutations with a per-visit order key so replay runs open -> arrival -> departure -> close; pass ids and transaction ids come from `newId()` on the device; show `weighbridge.pendingNumber` until the server returns `reportNo`
5. Chapter 10 hand-over: build `passSchema` payloads from the evidence and readings (`images[].evidenceId/plateReadingId/weightReadingId/textReadingId`, `scaleReadingId`, `confirmations`). When the Chapter 10 server exists, make `writeConfirmations` in `weighbridge/server/passes.ts` call its confirm function instead of inserting into `ocr_confirmations` itself
6. Component tests for the stepper screens; Chapter 12 adds its report hook to `afterCloseHooks` in `weighbridge/server/hooks.ts`

## Chapter 12 (partial)
Evidence integrity check and tests. PDFs, hooks, archive, exports and screens remain.

## Chapter 13 (PARTIAL: migration 1300 and pure engine with tests)
No Drizzle schema, services, API, screens, gateway module or translations yet.

## Chapter 14 (partial)
Pay engine, tests, migration. Server, screens, outputs, translations outstanding.

## Chapter 16 (partial)
- Done: encrypted backup and restore scripts for local storage, retention, tests. Needs pg_dump, pg_restore and tar on PATH.
- Restore drill: `npm run restore -- <file> --dry-run`, then restore into an empty database and folder.

## Chapter 17 (partial)
- Done: dashboard composition, search ranking/merge, notification preference logic, with tests. No screens: the app shell is not in the repository.

## Step 01a (Fix 01 part 1 of 3)
Files written: toolchain and config, i18n routing and scripts, fonts, global CSS, first pages, five foundation namespaces x 4 languages, tests, docs. In the authoring environment there was no network, so `npm install`, `tsc`, `lint` and `next build` were NOT run; only the i18n build/check scripts were run (with a stand-in ICU parser; the real `intl-messageformat` check runs on `npm run i18n:check`). Package versions were chosen from memory and are not verified against the registry. Still to do for the user: run the acceptance commands and fix anything they report. Next: Step 01b (design tokens, registries collector, app shell).

## Step 01b (Fix 01 part 2 of 3)
Done and seen passing in the authoring environment: `npx tsc --noEmit`, `npm test` (322 passed, DB tests skipped), `npm run lint` (0 errors), `npm run i18n:check`. Registry generator verified on temp trees and the real tree, and with a throw-away module nav (added, collected, removed). Edited existing `src/modules/print/pdf/PdfPage.tsx` only to fix a `react/jsx-no-literals` lint error. NOT done: visual check in a browser (dark mode classes are in place but not eyeballed); Combobox has no automated test. Next: Step 01c (UI kit B and app shell).

## Step 01c (Fix 01 part 3 of 3)
Written: UI kit A (Dialog, Sheet, Popover, Tooltip, Tabs, Badge, StatusPill, Card, Toast/Toaster/useToast, Skeleton, Spinner, ProgressBar, EmptyState, ConfirmDialog/useConfirm), four component test files, the dev gallery, `gallery` namespace and `ui` additions in 4 languages, ARCHITECTURE.md, README.md, CONVENTIONS.md additions, glossary extended to about 195 terms.
NOT run in the authoring environment (no network, `node_modules` absent): `npm install`, `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build`, and nothing was looked at in a browser. Only the i18n key checks were run, with a stand-in ICU parser. Run the full acceptance list (`npm install`, `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run i18n:check`, `npm run build`) and fix whatever it reports; likely spots are Radix prop typing in `Toast.tsx` and jsdom timing in `Toast.test.tsx`.

## Step 01c fixes
- `src/app/fonts.ts`: `next/font/local` needs literal `src` arrays; the `...weights()` spread broke the Vercel webpack build. Paths are now written out. `next build` verified to complete.
- `src/modules/offline/client/outbox.ts`: `flush()` cleared its shared-run marker inside the lock callback. With Web Locks granted synchronously (Node 24 has `navigator.locks`), the marker was set after the run had finished, so later flushes returned a stale promise and nothing was sent. It now tracks a `started` flag. Offline tests pass on Node 22 and 24.

## Step 02 (Fix 02 part 1 of 3)
Written: audit/numbering/notifications platform helpers and `sqlPorts` delegating to them; auth core (password policy, lockout, hashed opaque sessions, cookie, origin check, permissions, sign-in/out, password change, role seeding service); `apiRoute` with auth, permissions, zod, envelope, error mapping, idempotency, rate limit, logging; `apiFetch`; migration 0202; roleGrants for all ten roles in inventory, batches, weighbridge; 21 error codes x 4 languages; tests.
Seen passing here (no network, so no `npm install`; vitest, zod and drizzle replaced by small local stand-ins): 28 pure tests in `auth.test.ts`, `role-grants.test.ts` and `api.test.ts` (logic only). Syntax of every new file checked with esbuild.
NOT run: `npx tsc --noEmit`, real `vitest`, `route.test.ts` (uses `vi.mock`), `platform.db.test.ts` (needs `PG_TEST_URL`), lint, `npm run i18n:check`, `next build`. `bcryptjs` 3.0.2 was chosen from memory and `package-lock.json` does not list it yet.
Next (Fix 02 part 2): sign-in/sign-out/session/change-password routes and pages (use `signIn`, `setSessionCookie`, `landingFor`, rate limit `auth.login_attempts_per_minute`), seed script calling `syncRolesAndPermissions` with `permissionsEntries`/`roleGrantEntries`, first admin creation.

## Step 03 (Fix 02 part 2 of 3)
Written: roles and permissions catalogue with role defaults, seed script and `db:seed`, auth routes, sign-in, setup, change-password and account pages, middleware gate, auth components, `auth`/`roles`/`permissions` namespaces and error additions in four languages, tests. A first run of this step ended before the tests, docs and account page were written; those were finished in a second run, which also replaced a type cast in `setupRoute` and added `landingPath` so nobody lands on a page that does not exist yet.
Seen passing in the authoring environment (no network; vitest, zod, drizzle and intl-messageformat replaced by small stand-ins): 60 pure tests (`landing`, `permissions-matrix`, `auth`, `role-grants`), `npm run i18n:check` structure, esbuild syntax check of every changed file, `scripts/build-registries.mjs`.
NOT run: `npx tsc --noEmit`, real `vitest`, `schemas.test.ts` (needs real zod), `route.test.ts`, `platform.db.test.ts`, `setup.db.test.ts` (need `PG_TEST_URL`), `npm run db:seed`, `next build`, any page in a browser.
Next (Fix 02 part 3): users, roles and settings screens, audit viewer, notifications bell, and the app shell with role-based navigation.

## Step 04 (Fix 02 part 3 of 3)
Written: client auth provider and hooks, outbox user hooks (login, session change, sign-out, 401), unsent-work warning before sign-out, session/rate-limit/idempotency cleanup function and secret-guarded route with a daily Vercel cron, `/api/auth/check`, `CRON_SECRET` env, README first-run and cleanup sections, tests (origin/CSRF, cron secret, permission rule, route behaviour with mocks).
Seen passing here: `npm install`, `npx tsc --noEmit` (no errors), `npx eslint` on the auth module, api/auth routes, layout and env, `npm run i18n:check` (1133 keys x 4 languages), 24 new vitest tests.
NOT run: the database tests (no PostgreSQL here), `db:migrate`/`db:seed`/`/setup`/login in a browser, so the acceptance walk-through on a fresh database is still yours to run.
Defects fixed in this step: `rate_limits` (migration 0202) was missing from `NEVER_SYNCED` in `src/modules/sync/config.ts` (the sync classification test failed); `readBody` in `src/lib/api/route.ts` awaited `reader.cancel()` on a cloned body, which never settled for an oversized body without Content-Length, so the request hung (its test timed out). Full run: all tests pass except those skipped for lack of PostgreSQL.

## Step 05 (Fix 03 part 1 of 3) - UI kit B
Written: `Table` primitives, `DataTable` (client or server-driven sorting and paging, column menu, selection, row actions, sticky header, cards layout under 640 px, empty/loading/error states, CSV export), `Pagination`, `SearchInput`, `FilterBar`, `Tag`, `Kbd`, `CopyButton`, `ThemeToggle`, `LanguageSwitcher`, `PageHeader`, `KeyValueGrid`, `Stepper`, `DateField`, `DateTimeField` (plant time zone in, UTC ISO out), `ImageViewer`, `FileDropzone`; pure helpers `table-logic`, `datetime-logic`, `viewer-logic`, `file-logic`; `ui.*` keys in 4 languages (table, pagination, search, filter, tag, copy, theme, stepper, breadcrumb, datetime, date, imageViewer, dropzone); tests `DataTable.test.tsx`, `DateTimeField.test.tsx`, `kit-b-logic.test.ts`. `src/components/ui/index.ts` edited (exports appended).
NOT run here (no `node_modules`, no network): `npx tsc --noEmit`, `npx vitest run`, `npm run i18n:check`, lint, any browser check. Run them first.
Next (Fix 03 part 2): app shell, role-based navigation, user menu, 403 page.

## Step 06 - App shell (Fix 03 part 2)
Done: shell layout, permission-filtered sidebar/drawer/bottom bar, top bar, user menu, locale persistence, nav-logic tests (6 passing). Not verified: full `tsc --noEmit` and `npm run i18n:check` (dependencies not installed in the build sandbox) - run them locally.

## Step 07 (Fix 03 part 3 of 3) - app shell completed
Written: dashboard nav entry and page, getting-started checklist, 403/error/loading panels, session-expired and offline banners, route focus and announcement, AuthProvider expiry state, dev-users script, 4-language messages, 15 new tests.
Seen passing here: `npm install`, `npx tsc --noEmit` (no errors), `npm run i18n:check` (1245 keys x 4 languages), `shell-roles.test.ts` (15) and `nav-logic.test.ts` (6), 186 tests in components/auth/dashboard. One failure outside this step: `DataTable.test.tsx` "shows the empty, loading and error states" (missing NextIntlClientProvider in the test; Step 05 file, not touched).
NOT run: PostgreSQL (so `dev:users` only seen refusing production and remote databases), the app in a browser at 360/768/1440 px, `next build`.

## Step 08 (Fix 04 part 1 of 3) - users, roles, profile
Written: user and role services, 12 route files, users/roles/profile screens (permission matrix with search and select-all per group, one-time temporary password dialog), nav entries, four-language messages, tests (`admin-rules`, `admin-schemas`, `matrix-logic`, `admin-registry`).
Verification status is stated in the hand-off message of this step; nothing here is claimed as passing unless it was seen to pass. Not in this step: audit viewer, notifications bell and page (Fix 04 parts 2 and 3).

## Step 09 (Fix 04 part 2 of 3) - audit trail
Written: audit filters/list/facets/verify/export services and routes, audit trail screen with filter bar, detail sheet with before/after diff, integrity banner, CSV export link, nav entry, `audit` messages in four languages, tests (`src/modules/audit/audit.test.ts`), fix of the `ORDER BY seq` ordering in `verifyAuditChain`.
NOT run here (no `node_modules`, no network): `npx tsc --noEmit`, `npx vitest run`, `npm run i18n:check`, any database test, any page in a browser. Run them first.
Not in this step: notification bell and page (Fix 04 part 3).

## Step 10 (Fix 04 part 3 of 3) - notifications, audit action names
Written: notification list/unread/read/read-all routes, bell header widget, notifications page, language-aware rendering of stored notifications, translated audit action names in the audit screen and sheet, `notifications` messages, 9 tests (`notifications.test.ts`).
Seen passing here: `npm ci`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (no errors), `npx vitest run src/modules/notifications src/modules/audit` (27 tests), `npm run i18n:check` (1537 keys x 4 languages).
NOT run: any database test or route call (no PostgreSQL here), so the acceptance walk-through (user per role, tampered audit row fails verification, low-stock notification in the bell) and the 360/768/1440 px check in a browser are still to be done by you. `next build` not run.

## Step 11 (Fix 05 part 1 of 3) - settings framework
Written: settings registry/service/routes, generated Settings screen with editors, Localization/Print/Security definitions, registration of the inventory, batches and weighbridge settings, `settings` messages in 4 languages, 15 tests (`settings/settings.test.ts`).
Seen passing here: `npm ci`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (no errors), `npx vitest run src/modules/settings` (15 tests), `npm run i18n:check`. Related suites `src/components src/modules/auth src/i18n` pass except `DataTable.test.tsx` "empty, loading and error states" (renders without the next-intl provider; the file is unchanged by this step).
NOT run: any database test or route call (no PostgreSQL here), browser check at 360/768/1440 px, `next build`.
Not in this step: company profile, storage drivers (S3/Blob) and the files API (Fix 05 parts 2 and 3). The Print and Localization values are stored and readable with `getSetting`; the PDF engine and `DEFAULT_TIMEZONE` do not read them yet. The weighbridge `plate patterns` editor of the brief has no matching setting key in the existing code (only `plateThreshold`), so none is shown.

## Step 12 (Fix 05 part 2 of 3) - company profile
Written: company schema/services, `getCompanyProfile`, `getPrintOptions`, `/api/company`, `/api/settings/[key]`, company screen with image pickers, nav entry, `company` messages in 4 languages (plus `nav.company`, `settings.errors.version_conflict`), glossary rows, tests in `src/modules/company/company.test.ts`.
NOT run here (no `node_modules`, no network): `npx tsc --noEmit`, `npx vitest run src/modules/company`, `npm run i18n:check`, any database/route call, any browser check. Run them first.
Not in this step: S3/Blob storage drivers and the files API (Fix 05 part 3).

## Step 13 (Fix 05 part 3 of 3) - storage drivers, files API
Written: s3 and vercel-blob drivers over a shared object transport, driver selection, files upload/download/delete routes, `storage-copy.mjs`, FileDropzone in the company image pickers, `storage` and `print` messages (4 languages), tests `src/adapters/storage/storage.test.ts` and `src/modules/files/files.test.ts`.
Seen here: `storage-copy.mjs` copying local to local twice (second run skipped everything), JSON validity of the new messages, TypeScript syntax check of the new files.
NOT run (no node_modules, no network): `npm install`, `npx tsc --noEmit`, `npx vitest run`, `npm run i18n:check`, any database/route call, browser check. Run them first; the vitest fakes for `@aws-sdk/client-s3` and `@vercel/blob` need the packages installed.

## Step 14 (Fix 06 part 1 of 3) - master data API, CSV import/export, snapshot
Written: item, category, party and unit services, `/api/masterdata/*` routes, CSV parser/validator with preview and all-or-nothing commit, translated template and export, `GET /api/masterdata/snapshot` with ETag/304, migration 0301, `masterdata` messages in 4 languages, glossary and review notes.
Seen here: `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112 remains), `npx vitest run src/modules/masterdata` = 27 tests passed, including 5 against a real PostgreSQL 16 with all migrations applied (`masterdata.db.test.ts`, set `PG_TEST_URL`), `npm run i18n:check` (only the existing `print.paper.Letter` warnings).
NOT run: the routes over HTTP with a browser session (the 304 path of `snapshotRoute` is covered through `buildSnapshot` and `etagMatches`, not through `next start`), `npm run build`, the full vitest suite.
Not in this step: screens, setup assistant and the other parts of Fix 06.

## Step 15 (Fix 06 part 2 of 3) - master data screens
Written: items, item categories, suppliers/customers, units and conversions screens, CSV import wizard, nav and search entries, example category seed (0302), `items`/`parties`/`units` messages and `masterdata` additions in 4 languages, 14 tests (`masterdata-screens.test.ts`).
Seen here: `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/masterdata src/components/layout` (57 passed, 5 skipped database tests), `npm run i18n:check` (only the existing `print.paper.Letter` warnings).
NOT run: any route call or browser check at 360/768/1440 px, migration 0302 against PostgreSQL, `npm run build`. Note: `npm ci` fails here because `package-lock.json` lacks the Step 13 packages (`@aws-sdk/client-s3`, `@vercel/blob`); run `npm install` once.
Not in this step: setup assistant (later part of Fix 06).

## Step 16 (Fix 06 part 3 of 3) - setup assistant and number formats
Written: setup checklist (7 steps ticked from real data, confirm for default-backed steps), dashboard banner for admin and manager, number format editor with live preview, `setup` and `numbering` messages in 4 languages, audit action names, tests (`numbering/lib/formats.test.ts`, `setup/lib/steps.test.ts`, `setup/setup.db.test.ts`).
Seen here: `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/numbering src/modules/setup` = 13 unit tests plus 2 against PostgreSQL 16 with all migrations applied (company, 10 items, 5 parties, format change, `postStockMovement` against a created item, confirm steps to 7 of 7), `src/modules/masterdata` suites, `npm run i18n:check` (only the existing `print.paper.Letter` entries).
NOT run: routes over HTTP with a browser session, 360/768/1440 px browser check, `npm run build`. The existing `DataTable.test.tsx` fails here (no intl provider) and was failing before this step.

## Step 17 (Fix 07 part 1 of 2) - offline UI
Written: `SaveStateBadge`, `SyncStatusChip` + header registration, `OutboxView` and `/sync/outbox` page, `OutboxSync` mount in `AppShell`, `lib/status-view.ts`, `offline`/`sync` additions and `pwa` messages in 4 languages, 29 tests (`offline-ui.test.ts`), glossary and review notes.
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/offline src/components/layout src/modules/auth` (all pass), `npm run i18n:check` (only the existing `print.paper.Letter` warnings).
NOT run: any browser check at 360/768/1440 px, dark mode, an offline round trip in a real browser, `next build`.
Still to do (RESUME POINT, Chapter 4 items 6-11): next file = `src/app/[locale]/(public)/offline/page.tsx`, then `src/app/sw.ts` + `next.config.ts`, `src/app/manifest.webmanifest/route.ts` + icons, `install-prompt.tsx`, `update-toast.tsx`. The `pwa` messages already exist.

## Step 18 (Fix 07 part 2 of 2) - PWA
Written: Serwist worker + tested route rules, offline page, dynamic manifest, generated icons, install prompt, update toast, `next.config.ts` (worker, `/sw.js` headers), item create form on the offline queue, `docs/PWA.md`.
Seen here: the pure logic (`sw-rules`, `pwa-logic`, `manifest`) asserted under Node 22 with the same cases as the vitest files; icons rendered and viewed; JSON of `pwa` messages identical in 4 languages.
NOT run (no node_modules, no network): `npm install` (new packages `serwist`, `@serwist/next` 9.0.14 - check the version exists), `npx tsc --noEmit`, `npx vitest run src/modules/offline`, `next build`, any browser check (offline toggle, reload, exactly-once delivery, install, Lighthouse PWA). Run them first.

## Step 19 (Fix 08 part 1 of 2) - print dialog
Written: `PrintDialog` + `PrintButton` (`@/modules/print/client`), `POST /api/print/audit` (one hash-chained `print.document` row per print, download or open), `GET /api/print/defaults`, `print/lib/{schemas,dialog-logic}.ts` (`printQuerySchema` for document endpoints), `print/{nav,permissions,settings}.ts` (new permission `system.diagnostics`, new setting `print.document_locale`), `print` dialog messages and `settings`, `permissions`, `audit` additions in 4 languages, 14 tests (`dialog-logic.test.ts`).
Seen here: `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/print src/modules/settings src/modules/auth` (160 passed), `npm run i18n:check` (only the existing `print.paper.Letter` entries).
NOT run: the dialog in a browser (360/768/1440 px, dark mode, real print), the routes over HTTP, `next build`. A document endpoint must read `printQuerySchema` and answer with `pdfResponse`; the dialog does not exist on any page yet.
Not in this step: report viewer and PDF self-test page (next part of Fix 08).

## Step 20 (Fix 08 part 2 of 2) - report viewer, PDF self-test
Written: migration 0501, report viewer (filters from schema, sortable paged table, totals, presets, Excel/PDF/CSV/Print), reports index, report API routes (view, export, presets), PDF self-test route and page, nav entries, role grants for `reports.view`, `reports`/`print`/`nav` messages in 4 languages, `viewer-logic.test.ts`.
NOT run (no node_modules, no network): `npm install`, `npm run registries` (needed for the new nav entries), `npx tsc --noEmit`, `npx vitest run src/modules/reports`, `npm run i18n:build`, `npm run i18n:check`, migration 0501, any route call, any browser check (self-test pages, 360/768/1440 px, Chrome print). Key parity of the three changed namespaces was checked with a script (identical in 4 languages).

## Chapter 6, Fix 09 part 1 (step 21): inventory API routes
Done: all inventory routes (stock, ledger, movements, receive/dispatch/adjust/reverse, lots, counts, alert rules, reason codes), `permissions.ts` grants for all ten roles, attachment file purpose, 7 new error messages in 4 languages, tests `routes.test.ts` and `lib/api-schemas.test.ts`.
NOT run (no node_modules or network in the build sandbox): `npx tsc --noEmit`, `vitest`, `npm run i18n:check`. New files were only syntax-checked. Run them first.
RESUME POINT: Fix 09 part 2 - screens: next file = `src/modules/inventory/nav.ts`, then components and pages under `src/app/[locale]/(app)/inventory/`, then `settings.ts`, `dashboard.ts`, `search.ts`.

## Chapter 6, Fix 09 part 2 (step 22): inventory screens
Done: all nine screens plus the pages, nav, search, dashboard card, `inv` messages in 4 languages, glossary and review notes, tests.
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/inventory src/modules/auth src/modules/settings src/modules/reports` (236 passed, 42 database tests skipped), `npm run i18n:check` (only the existing `print.paper.Letter` and `reports.viewer.excel` entries).
Fixed on the way: tonne view rounded small quantities to 0; `inventory/permissions.ts` broke three earlier auth tests (explicit `admin` key, manager without `inventory.settings`).
NOT run: any database test or route call, the screens in a browser at 360/768/1440 px, dark mode, `next build`.
Not in this step: later parts of Fix 09 (see the step list).

## Chapter 6, Fix 09 part 3 (step 23): dashboard by type, lot and movement search
Done: stock-by-type dashboard card, lot and movement search providers, messages in 4 languages, `overview.test.ts`.
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/inventory src/modules/auth` (211 passed, 42 database tests skipped), `npm run i18n:check` (only existing print.paper.Letter / reports.viewer.excel entries).
NOT run: database tests, route calls, browser checks at 360/768/1440 px, offline receive round trip, `next build`.

## Chapter 7, Fix 10 part 1 (step 24): batches API routes
Done: 14 route files under `src/app/api/batches/**`, handlers `batches/server/routes.ts`, `batches/lib/api-schemas.ts` (+ 12 tests), `batches/permissions.ts` for all roles, `batches.errors.code_not_found` in 4 languages.
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/batches src/modules/auth/role-grants.test.ts` (68 passed, 16 database tests skipped; the label-height test passes after install, no fix needed), `npm run i18n:check` (only existing print.paper.Letter / reports.viewer.excel entries).
NOT run: routes over HTTP, database tests (`PG_TEST_URL`), `next build`.
RESUME POINT: Fix 10 part 2 - screens: next file = `src/modules/batches/nav.ts`, then pages under `src/app/[locale]/(app)/batches/`, then `settings.ts` registration check, `dashboard.ts`, `search.ts`; part 3 follows.

## Chapter 7, Fix 10 part 2 (step 25): batch screens
Done: register, detail, issue, output, traceability, labels/status/reverse dialogs, nav, search, `bat` messages in 4 languages, `screen-logic.test.ts`.
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/batches/lib/screen-logic.test.ts src/modules/auth src/components/layout`, `npm run i18n:check` (only existing print.paper.Letter / reports.viewer.excel entries).
NOT run: screens in a browser (360/768/1440 px, dark mode, Amharic wrap), routes over HTTP, database tests, `next build`.
RESUME POINT: Fix 10 part 3; batch dashboard card registration (`batches/dashboard.ts`) not yet done.

## Chapter 7, Fix 10 part 3 (step 26): batch dashboard, custom-fields editor, checks
Done: `batches/dashboard.tsx` (two cards), `BatchWidgets.tsx`, `CustomFieldsEditor.tsx` wired into `SettingControl.tsx`, `bat.dashboard.*` and `settings.editors.customFields.*` in 4 languages, `part3.test.ts` (11 tests).
Seen passing here: `npm install`, `npm run registries`, `npm run i18n:build`, `npx tsc --noEmit` (only the existing error in `src/adapters/storage/storage.test.ts` line 112), `npx vitest run src/modules/batches src/modules/settings src/modules/auth` (223 passed, 43 database tests skipped), `npm run i18n:check` (only the existing print.paper.Letter / reports.viewer.excel entries).
NOT run: screens in a browser (360/768/1440 px, dark mode, Amharic wrap), the acceptance walk-through over HTTP (create, issue, output with 12 bundles, labels PDF x2 and ZPL, hold/release, trace, refused dispatch), database tests (`PG_TEST_URL`), `next build`.
RESUME POINT: none for Fix 10; run the acceptance walk-through against a real database.

## Chapter 8, Fix 11 part 1 (step 27): quality server
Done: parameters CRUD, versioned templates, example B500B 16 mm template (labelled example only), inspections (draft, judge, submit with hold + notification on fail), `approveInspection`, `decideHold`, separation-of-duties setting, `quality` messages in 4 languages, `template.test.ts`. Also fixed the Vercel lint failures in `batches/components/{BatchDetailScreen,IssueScreen,TraceViews}.tsx`.
Seen passing here: `quality-lib.test.ts` and `template.test.ts` (19 tests) in isolation. NOT run: `tsc` on the full project, database tests, `i18n:check`, `next build`.
RESUME POINT: Fix 11 part 2 - signing keys, certificates, routes (`apiRoute`), screens.

## Chapter 8, Fix 11 part 2 (step 28): certificates, signing, quality API
Done: certificate issue / supersede (new version, old one marked superseded) / revoke, Ed25519 signing with encrypted key (`APP_SECRET`) or `CERT_SIGNING_PRIVATE_KEY`, hash chain, public verification by token, certificate PDF with QR, all `/api/quality/**` routes, 13 new error messages and the `quality.cert.*` PDF texts in 4 languages, tests `signing.test.ts`, `certificate.test.ts`, `quality.db.test.ts`.
Seen here: the signing, encryption and hash/tamper logic executed standalone with Node 22 (intact: authentic; one changed byte: hash mismatch; recomputed hash: signature invalid).
NOT run (no node_modules or network in this sandbox): `npx tsc --noEmit`, `vitest`, the PostgreSQL test (`PG_TEST_URL`), `npm run i18n:check`, routes over HTTP, the certificate PDF render.
Public QR link currently opens `/api/verify/<token>` (JSON); the human verify page comes with the screens in Fix 12.
RESUME POINT: Fix 12 - quality screens, nav, dashboard, search; add the verify page.

## Chapter 8, Fix 12 part 1 (step 29): quality screens
Done: all quality screens listed above, `qc` messages in 4 languages (key parity of en/hi/am/om checked, every key used by the components found), `nav.quality*` labels, `screen-logic.test.ts`.
Seen here: JSON validity and key parity of the four `qc.json` files; every static `t('...')` key used by the components exists; all relative and `@/` imports of the new files resolve.
NOT run (no node_modules or network in this sandbox): `npx tsc --noEmit`, `npx vitest run src/modules/quality/lib/screen-logic.test.ts`, `npm run i18n:build`, `npm run i18n:check`, `npm run registries`, screens in a browser.
RESUME POINT: Fix 12 part 2 - certificate PDF review and the human verify page (`/verify/<token>`).

## Chapter 8, Fix 12 part 2 (step 30): certificate PDF and public verify page
Done: PDF layout with grade, conform/decision banner, signature fingerprint, previous-certificate reference, QR to `/{locale}/verify/{token}`, customer/office copy labels, A4/Letter, stored through `saveGeneratedDocument`; public verify page; `quality.cert.*` and `quality.verify.*` in 4 languages.
Not verified here (no node_modules or network): `tsc`, vitest, PDF render, the page in a browser.

## Chapter 8, Fix 12 part 3 (step 31)
Added: public key at `/.well-known/certificate-key`; verify page newer-version link, revoke reason, key fingerprint; quality search, dashboard, four reports; texts in 4 languages.
Not done: settings for certificate footer text and default standard text. Not run: tsc, vitest, registries, browser.

## Step 32 (Chapter 9, part 1)
- Camera API and browser manager added. No UI yet; API not tested against a database.

## Step 33 (Chapter 9, camera sandbox)
Done: hook, new-camera notice, 640x360 preview, reconnect, simultaneous `captureAll()`, workstation prompt, `cameras.workstation.*` and `cameras.capture.*` in 4 languages.
Seen passing: `tsc --noEmit`, `vitest run src/modules/cameras` (9 tests), `i18n:check`.
NOT run: real cameras or a browser, routes against a database, `next build`.

## Step 34: partial
Added dialog, setup page, health widget, role grants. Open: ROI tool, purpose selector, settings.ts, `gateway` namespace, gateway status area, tests.

## Step 35 (partial)
Gateway core added; tsc and 3 unit tests passed in the service. Discovery and ERP pairing UI remain.

## Step 36 (partial)
Gateway: simulator, ONVIF/Bonjour discovery, packaging. NOT run: tsc, vitest, a live gateway (no packages offline). Open: handler and reconnect tests, ERP discovery UI.

## Step 37 (partial)
Added `src/adapters/gateway` (typed client, token, SSE with reconnect, tests). Manager takes stills from `snapshot.jpg` for MJPEG sources. Open: ERP discovery UI, add-by-address dialog, status panel, settings, `gateway` translations, live acceptance.

## Step 38 (partial)
Added OCR server core. Open: settings, worker proxy, thumb, list for pass, weighbridge writeConfirmations still writes its own rows.

## Step 39 (part 2)
Browser/worker OCR driver written. tsc and vitest NOT run (no package registry access).

## Step 40 (partial)
Added `@/modules/ocr/client` (uploadEvidence, readCapture, OcrVerifyCard) and `ocr.verify.*` in 4 languages. tsc and tests NOT run. Open: OcrVerifyList, detected box, OCR Lab, nav.ts, settings.ts, evidence namespace.

## Step 41: Python OCR worker
Seen passing: `pytest` (57 tests, Python 3.11, Tesseract 5.3.4), `tsc --noEmit`, live uvicorn read on a simulator frame.
NOT run: PaddleOCR inference (models unavailable offline; only its decoder wrapper was checked), `docker build`, real camera images.
Known: Tesseract misreads the slashed zeros on the simulator's bitmap plate. `package-lock.json` is out of sync with `package.json` (tesseract.js); run `npm install`.

## Step 42: OCR worker wiring (Chapter 10, Fix 16 part 2)
Done: server and browser-direct drivers, proxy, health, OCR Lab, 4 languages, docs, compose.
Seen passing: `tsc --noEmit`, `i18n:check`, `vitest run src/modules/ocr` (11), `pytest` (58, Python 3.12, Tesseract 5.3.4).
Live uvicorn through the ERP proxy code: weight 18250, plate MH12AB1234, wrong token rejected.
NOT run: OCR Lab in a browser (no database), `docker build`, PaddleOCR inference, `next build`, real camera photos.

## Step 43 (Chapter 11, part 1): API complete
Routes, role grants and route tests added. `tsc --noEmit` and weighbridge tests passed (database tests skipped: no PG_TEST_URL). Next: screens (part 2).

## Step 44 (partial): weighbridge lists
On-site board, transactions list, nav; store_keeper weighbridge grant removed. tsc passed. 2 shell-roles tests fail with or without this change.
RESUME: transactions/[id] detail + cancel dialog, vehicles, drivers, today strip, search.ts.

## Step 45 (partial)
- weighbridge/lib/console.ts: buildPass() + tests, console_* errors in 4 languages. Gate console screen not built yet.

## Step 46 (partial)
- Review and close screen. `tsc --noEmit` and review tests (2) passed. Full suite and build not run.
RESUME: weighbridge/components/GateConsole.tsx (arrival capture from Step 45, then departure pass).

## Step 47 (partial)
- PassCapture + /weighbridge/gate/[id]?pass=arrival|departure. Manual weight only. No start form, scale/plate OCR, nav entry.
RESUME: weighbridge/components/GateConsole.tsx (start form, deriveStep, OCR, nav).

## Step 48 (partial: Chapter 12 PDFs)
- weighbridge/pdf (model, document, route): GET /api/weighbridge/transactions/[id]/report. PDF render and 1/2-copy page counts not tested.

## Step 49 (partial)
- Full report stored on close; arrival slip stored when arrival is confirmed.
RESUME: PrintDialog + reprint (watermark, counter, audit), archive, reports.ts, integrity screen.

## Step 50: weighbridge reports, printing, archive, integrity (Chapter 12)
Written: see CODEBASE_MAP. Seen passing: `lib/print.test.ts` (5, run with node:test), translation key/placeholder/script check for touched namespaces.
NOT run: `tsc` with project dependencies, vitest, `next build`, PDF rendering (Hindi/Amharic not visually inspected), browser print, database (no npm registry or database available).
Open: the print record is sent by the print dialog, so a PDF opened by direct URL is not counted. Gate console start form (Steps 45/47) is still missing.

## Step 51: attendance server layer
Done: schema 1301, services, punch import, settings, permissions, translations (en/hi/am/om), tests.
Seen passing: `tsc --noEmit`; `attendance.test.ts`; `attendance.db.test.ts` logic on in-process PGlite (not on a PostgreSQL server); `i18n:check`.
Known failures that predate this step: two auditor/manager grant tests (`weighbridge.reports`).

## Step 52: attendance API
Done: API routes, permission-matrix and input tests, `attendance.errors.invalid_upload` (4 languages), manager grants.
Seen passing: `tsc --noEmit`; `src/modules/attendance` vitest 58/58 including the database tests on PostgreSQL 16; `i18n:check`.
Not run: `next build`, lint, the full test suite.
Open: the same user may enter and approve a manual punch (no separation-of-duties rule). `package-lock.json` is out of step with `package.json` (`npm ci` fails on `@swc/helpers`).

## Step 54: ADMS gateway module
Done: gateway plug-in, durable queue, simulator, 11 tests, 3 error keys in 4 languages.
Seen passing: gateway `tsc --noEmit` and the 11 tests; root `tsc --noEmit`; `i18n:check`; simulator -> gateway -> stand-in ERP run.
Not run: a real terminal, the real ERP ingest (not built), Windows, Docker.
Open: ingest route and device screens (next part). `services/device-gateway/package-lock.json` lacks `bonjour-service` (`npm ci` fails there); this predates the step.

## Step 55: fingerprint ingest (ERP side)
Written: routes, service, device screen, translations (en/hi/am/om).
Seen passing: `lib/ingest.test.ts` 7/7 (node:test shim, zod 3 in place of the project's zod 4); translation key and placeholder parity for `devices`, `attendance`, `nav`; simulator -> real gateway parser/queue/forwarder -> stand-in ERP using the real signature check (ERP down, lost answer, retry: each punch stored once).
NOT run (no project dependencies or database): project `tsc`, vitest, `i18n:check` ICU parse, `devices.db.test.ts`, the real ingest route on PostgreSQL, the screen in a browser, a real terminal.
- Fix after the first Vercel build: `ingest.test.ts` imported a gateway file, so the app type check failed (TS5097). The import is removed and an unused import in `server/devices.ts` dropped.

## Step 56 (partial)
Payroll foundations only; see CODEBASE_MAP. Not verified by tsc, tests or PostgreSQL.

## Step 57 (partial)
Advances server and API only; see CODEBASE_MAP. Not verified: no dependencies or PostgreSQL available.

## Step 58 (partial)
Payroll periods/runs server and API, error texts in 4 languages. `tsc --noEmit` passed. Not run on PostgreSQL.

## Step 59 (part 1)
Sync tests 4/4 on PostgreSQL, tsc clean, i18n:check ok. Push, duplicate push, conflict and pull smoke-tested once. `npm ci` fails: lockfile misses @swc/helpers@0.5.24.

## Step 60 (part 2)
Sync worker, instrumentation hook, standalone entry, generated-column fix, tests. Only a syntax check was run: tsc type check, vitest, i18n:check and PostgreSQL NOT run (no dependencies or database).

## Step 60 re-check (2026-12-24)
Worker, peer endpoints, translations and two-database tests were already present. Added a duplicate-delivery / altered-rows test. `tsc` and vitest NOT run (no package registry or PostgreSQL available).

## Step 61 (partial)
Truthful `/api/sync/status`, new `/api/sync/records` and `/api/sync/admin`, `/sync` screen, nav, `sync_admin` (4 languages). `tsc`, 12 tests and i18n:check passed. Not run against PostgreSQL or two instances. Still open: blob sync, sync now, conflict resolution, settings, dashboard tile, public certificate check.

## Step 62 (part 1 of 4)
Vercel kit: build-time migration switch, config warnings, noindex header, deploy guide. `tsc --noEmit`, 4 new tests and `npm run build` passed (local, Node 22; not deployed to Vercel, no PostgreSQL). No new UI strings. Next: part 2.

## Step 63 (Fix 24, part 2 of 4: server target)
Deployment kit added. Passed: standalone build (Node 22, npm install), server start with /api/health and /sw.js, `tsc --noEmit`, 1 new test, `docker compose config`, `nginx -t` (LAN config). NOT run: docker image build or compose up, PostgreSQL, Windows scripts, Lets Encrypt. `npm ci` fails on npm 10 (lock file misses @swc/helpers), so the image uses `npm install`. No new UI strings. Next: part 3.

## Step 64 (Fix 24, part 3 of 4: backups and migration)
Done: backup integrity check, retention check, off-site S3 copy, schedules, Backups page (4 languages), maintenance mode, Vercel to server migration script and guides.
Seen passing (PostgreSQL 16, Node 22): `tsc --noEmit`, `i18n:check`, new tests; backup, off-site upload and restore dry run; Backups API start/verify/download/damage detection and maintenance block under `next dev`; migration to a second database (passed) and a forced failure (maintenance switched off again). Off-site and hosted blobs were simulated by a local S3 stand-in.
Not run: `npm run build`, Docker, systemd, Windows script, real S3, Vercel Blob, Supabase or Neon, browser view of the page. No system-health screen (not in this step's item list).
Full vitest: 8 failures (auditor role grants, offline messages), the same 8 as in the untouched zip.

## Step 65 (part 4 of 4: system health, partial)
Added `modules/system`, page `/system` (`system.view`), migration check in `/api/health?deep=1` (503 when pending).
Not built: app_logs table and recent errors, log retention setting, rate limits, graceful shutdown, diagnostics bundle, OCR/gateway/camera/sync checks, OCR lab link, deploy_checks namespace.

## Step 66 (partial)
Done: dashboard personalisation and 3 widgets. Open: remaining KPIs, charts, filters, auto-refresh, PDF/Excel, reports hub.

## Step 67 (part 2 of 4: reports hub)
Built: reports hub (search, favourites, recent exports), 4 languages. Checked: the 4 cases in `hub.test.ts` (run with tsx and a vitest stand-in), strict type check of `lib/hub.ts`, syntax of the new route and component, message key parity.
Not run (no dependencies or database available): full `tsc --noEmit`, vitest, i18n:check, SQL, browser.

## Step 68 (partial)
Done: command palette. Checked: strict type check of `lib/commands.ts`, its logic with a tsx script, syntax of palette and route. Not run: full `tsc --noEmit`, vitest, i18n:check, browser (no dependencies).
Open: notification preferences, help sheets, shortcut overlay, first-login tour; `dashboard`, `hub`, `help`, `tour` additions.

## Step 69 (partial): help page
Added `/help` (topics filtered by permission, 4 languages) and `src/modules/help`. Checked: tsc --noEmit clean; help tests 5/5. i18n:check reports 6 problems, all language names in search.languages. Not run: build, lint, full tests, browser. Open: notification preferences, shortcut overlay, first-login tour, polish pass, USER_GUIDE.md.

## Step 70: final audit, build integrity
Build, type, lint, translation and test checks pass (AUDIT_MATRIX.md). Added the gate console start screen (`/weighbridge/gate`), `/weighbridge` redirect, gate links on visit lists and reports. Open items: AUDIT_STATE.md. Browser click-through and hardware not tested.

## Step 71: final audit, database integrity
Fresh migrate, double seed and demo load pass. Fixed the employee photo query, TRUNCATE gaps (1704) and two schema mismatches. With all database URLs set: 1139 tests pass, tsc and i18n:check clean. Not run: build, browser, hardware.

## Step 72 (partial)
/sync page guarded; camera event/heartbeat writes need weighbridge.operate or cameras.configure. Not run: tsc, tests. Requirement traceability still open.

## Step 73 (Fix 26, part 4 of 5: runtime verification, partial)
Added the CI runtime gate and journey script. Static wiring, translation and route-guard checks found no defect. Not run: dependencies, tsc, vitest, build, server, PostgreSQL, the workflow itself. No app code changed.

## Step 74 (final audit): PARTIAL
Float stock sum fixed. typecheck, lint, test and build not run (no dependencies). See AUDIT_STATE.md.

## B1 (part)
Added purpose selector and scale-display ROI editor (SlotSettings.tsx). Settings files added. Not type-checked.

## B2
Gate capture: live tiles, OCR with ROI, verify cards, manual and camera-failure fallbacks, server confirmation rule. Not type-checked or tried on cameras. Offline OCR originals are not kept (see B3).

## B3
Stepper, departure matching, mismatch warning, gate tests. Fixed offline replay: evidence uploads first; close shares the visit order key. Not type-checked or run.

## B4
Pay rule versions, preview, pay profiles with encrypted bank details, advances screen. Not type-checked or run against a database.

## B4
Pay rule versions, preview, pay profiles with encrypted bank details, advances screen. Not type-checked or run against a database.

## B4
Pay rule versions, preview, pay profiles with encrypted bank details, advances screen. Not type-checked or run against a database.

## Fix B5: payroll run screens
- Pages `/payroll/{periods,history,adjustments}` and `/payroll/run/[periodId]` (attendance check, calculate, review with change since the previous run, approve, lock). Nav entries added.
- Routes: `/api/payroll/runs/{detail,check}`, `/api/payroll/adjustments` (+`/options`), `/api/payroll/config`, `DELETE /api/payroll/periods`. `POST /api/payroll/runs` now takes only `periodId` and `exclusions`; rounding and hours come from settings.
- Settings (`payroll/settings.ts`, written with `payroll.rules`): period type, hours per day, rounding, decimals, currency display, second approver. Migration 1705.
- Rules added: approval recalculates and refuses changed figures; no approval before the period ends; one approved-unlocked run at a time; only an approver may leave a day out; a monthly salary needs a 28-31 day period; inactive staff without an end date are not paid and are listed; one advance-recovery component takes the instalment.
- Attendance Approvals accepts `?from&to`; the day board accepts `?date&q`. Added the missing `settings.groups.quality` label.
- Policy to confirm with the client: daily-paid staff are currently paid for weekly offs and holidays.

## Fix B6: payroll outputs
- The services, routes, payslip PDF, reports, dashboard tile and messages were already in the code; the screens were not.
- Run screen (approved or locked): payslips (all, parts of 100, or one person; 1 or 2 copies in `PrintDialog`), register Excel/CSV/PDF, accounting CSV, bank file with layout choice and the list of people left out.
- Settings > Payroll: bank file layout editor. Rules screen: add a shipped standard component. `PrintDialog` takes `copyNames`.
- Registries regenerated (payroll settings, reports and dashboard were missing from the committed `src/generated`).
- Checked: message key parity (en/hi/am/om) for payroll, payslip, settings, paycomponents, reports. NOT VERIFIED: typecheck, tests, i18n:check, build, payslip PDF rendering, browser (dependencies could not be installed).

## Fix B7: small fixes
- System page reads the real signing-key state (`signerState`), read-only.
- `/api/sync/status` needs a session.
- Typed attendance (manual, correction, shift sheet) needs a second person to approve: setting `attendance.separation_of_duties`, on by default. Approvals shows "Entered by". Imported terminal files are not covered.
- Settings `quality.certificate_footer` (frozen and signed into new certificates) and `quality.default_standard_text` (prefills new templates; the example template keeps its disclaimer).
- Weighbridge global search (`weighbridge/search.ts`); a vehicle hit opens Transactions filtered by plate.
- `excel` allowed as an untranslated word (the i18n check failed on `payroll.outputs.excel`). Removed the empty `rebar-erp.txt`.
- Checked: typecheck, lint, 1188 tests including the database ones, i18n check, build, smoke against `next start`, certificate footer in Hindi and Amharic.

## Fix B8: vehicles and drivers
- Pages `/weighbridge/vehicles` and `/weighbridge/drivers` (`weighbridge.view`; add and edit need `weighbridge.operate`) with search, filter, sort, paging, add/edit and a history sheet: visits, plus registry changes for `audit.view`. Nav entries added; a vehicle search hit now opens the vehicle page.
- APIs extended: `POST /api/weighbridge/vehicles` takes `id` (edit) and `createOnly` (refuse a registered plate instead of overwriting it); `GET` takes `sort`, `direction`. `GET /api/weighbridge/drivers` now returns `{rows,total,page,pageSize}` and takes `status`, `sort`. Transactions take `vehicleId`, `driverId`.
- Rules: a plate can be corrected only while no visit uses the vehicle; renaming a driver onto another is refused. Registry audit rows now carry before/after (the ID note text is left out).
- Driver history matches name and phone, because visits store the driver as text.
- Checked: message parity and brace balance in four languages (without ICU parsing), registry generation. NOT VERIFIED: typecheck, lint, tests, i18n:check, build, browser.

## Fix B9: weighbridge archive and reports
- Archive filters by party, material, operator and "has corrections"; Excel/CSV export of every stored field (report `weighbridge.records`).
- Bulk download of up to 25 closed visits as one PDF or a ZIP (`POST /api/weighbridge/history/bulk`, needs `weighbridge.reports`). Each visit counts as issued, so without `weighbridge.reprint` none may have been issued before. ZIP files are archived like single prints; the combined PDF is not.
- Reports `weighbridge.summary`, `.rates` (reading corrected, manual weight, camera failure), `.statement` (party required) and `.exceptions`.
- Report engine: a report can limit its formats and require filters; filters can offer records by name (`meta({ lookup })`).
- Checked: typecheck, lint, 1204 tests including the database ones (timezone UTC), i18n check, build, smoke, and the new exports and screens against `next start` with demo data.

## B10 Network cameras
- /cameras: gateway status, pairing token, add camera by address with preview, assign or remove.
- Network cameras now show a picture on /cameras and the gate tiles; the connection check uses a still.
- Not verified: typecheck, tests, build, simulator run.

## B11 part 1
Plant files now copy to head office after their records, with hash check and retry. Not verified.


## B12 System page
OCR, gateway, camera and sync checks; app_logs with retention; diagnostics download; sync worker stops on SIGTERM. Not verified.

## B13 Dashboards (partial, 2026-12-27)
Added a management summary to /dashboard and report `dashboard.management` (PDF, Excel, CSV). Added recharts 2.15.4; package-lock.json not yet updated. NOT VERIFIED: no dependencies could be installed.
Then added produced tonnes and pieces, and a date-range test. B13 code complete, still NOT VERIFIED.

## Fix B14: preferences and help (2026-12-27)
- `/notifications/preferences`: alert types, desktop pop-ups (with browser permission and a test), quiet hours in plant time, reset to plant defaults. Muted types leave the bell, list and count. Settings > Notifications holds the plant defaults. API `GET/PUT/DELETE /api/notifications/preferences`.
- "?" in the top bar of every signed-in screen: the guide for that screen first, role guides, search. `/help` uses the same list. Shortcut list (`?`, `H`, `G` then `H`/`N`/`R`; single keys can be switched off).
- First-login tour per role, skippable, remembered per user (`/api/help/tour`), repeatable from Help. Existing users see it once after the upgrade.
- Migration 1708 (`notification_preferences`, `user_tours`; never synced). `docs/USER_GUIDE.md`.
- Also fixed: top bar 20 px too wide at 360 px; theme button moved to the account menu on phones; two lint errors; `package-lock.json` lacked recharts (B13), so `npm ci` failed.
- A new alert type must be added to `notifications/lib/types.ts`; a new screen needs a route in `help/lib/topics.ts` (a test checks every menu entry).

## Fix B11: head-office sync (2026-12-27)
- Gate photos (`evidence_images`) and issued PDFs (`generated_documents`) were never copied; only `files` rows were. Migration 1709 queues all three, including existing ones.
- Large files go in 1 MB parts and resume. Settings > Head-office sync (set at head office): batch size, interval, upload limit, attempts per file.
- Sync page: Sync now, file problems, conflicts with a decision. Plant: keep, or ask head office. Head office: keep, or use the plant value (never for accounts, roles or keys). Dashboard tile.
- Certificates: signing keys now arrive inactive on the other side (a second active key would have stopped sync); setting `quality.verify_base_url` points QR codes at head office.
- Checked: syntax of changed files, message key and placeholder parity, `src/modules/sync/blob.test.ts` run with stand-ins for vitest and drizzle. NOT VERIFIED: typecheck, lint, tests with real packages and databases, i18n:check, build, browser.

## Fix B15: final verification (2026-12-28)
- The seeded `hr` role could not be assigned, filtered or edited: role keys had to be 3+ characters. Existing keys may now have 2; new roles still need 3.
- Hydration errors: Chrome has no Oromo date data (screen dates now use English for `om`, PDFs unchanged); batch and quality dates had no plant time zone; notification preferences could draw data before the server placeholder was replaced.
- Long status pills wrap on phones. Payroll review no longer asks for bank totals before approval.
- `weighbridge.auto_fullscreen` did nothing and the gate had no full-screen button. Both added; browsers need a first tap.
- `tests/unit/access.test.ts` checks every API route and page guard; a new route changes `route-access.txt` (review, then `-u`). The auditor bulk export is allowed by design.
- Packages: vitest 4, jsdom 27, pdfjs-dist 6, semver override, Vite held on 7 (8 does not parse our test JSX). Gateway: fastify 5.12.8, tsx, vitest; its lockfile was out of sync, so `npm ci` failed there.
- Open: 4 high audit findings (`zod` bundled under `@vercel/blob` 2.x; fixed only in blob 3, new at the time). Check again before go-live.
- Open: real cameras, scale-display OCR, desktop pop-ups and the Vercel deployment are untested; hi/am/om text needs a native reader.
- Open: the gate Start screen takes the driver as typed text; a missing-picture reason is saved in the operator's language; an auditor's bulk download counts as an issued copy; the B11 certificate clash at head office.

## Review of the merged build (2026-12-29)
- A visit could not be cancelled from any screen. Added to the visit page for `weighbridge.cancel`.
- Movement ledger, movement detail and stock count dates were invalid; one shared `parseDbDate` now reads database timestamps.
- Batch consumption report failed with a 500 for lots booked by hand (no label for that source). Unknown sources now read "Other record".
- QC manager and quality technician could not read master data: blank product names on templates, empty customer picker on certificates. Granted `masterdata.view` (applied by `db:seed`, which the Vercel build runs).
- Vercel: pages that import the PDF code lacked pdfkit's built-in fonts; `next.config.ts` now includes them everywhere.
- Live site (needs action, no code change): storage is `local`, so every upload fails; connect a public Blob store. `OCR_DRIVER` should be `browser`.
- Open: inventory reason codes cannot be added or edited in any screen (the API only lists them).

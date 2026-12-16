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

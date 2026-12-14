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

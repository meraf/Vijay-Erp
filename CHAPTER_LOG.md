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

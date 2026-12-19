# PWA and service worker (Step 18)

- Worker source: `src/app/sw.ts` (Serwist), built by `@serwist/next` into `public/sw.js` on `next build` (git-ignored). Registered by `PwaClient` (mounted in `src/app/[locale]/providers.tsx`).
- **Off in `next dev`.** Set `ENABLE_SW_DEV=1` to test it in dev; `DISABLE_SW=1` turns it off in any build (flag is exposed to the browser as `NEXT_PUBLIC_SW_ENABLED`).
- What is stored (rules live in `src/modules/offline/lib/sw-rules.ts`, tested): `/_next/static`, icons, fonts, images (cache-first); pages (network-first, 4 s timeout, 24 h); `GET /api/masterdata/snapshot` (stale-while-revalidate).
- **Never stored:** every other `/api/*` route (health, sync status, auth, audit, payroll, personal data), and the pages `/login /change-password /account /audit /payroll /hr /attendance /users /setup`. Add a prefix to `SENSITIVE_PAGE_PREFIXES` or an API path to `SWR_API_ALLOW_LIST` to change this; the unit test lists the contract.
- Offline fallback: `/{locale}/offline` (precached for en, hi, am, om). Its "Open outbox" button works offline.
- Updates: a new worker waits; the toast "A new version is ready" sends `SKIP_WAITING`, the page reloads once. Unsent outbox items live in IndexedDB and survive.
- Manifest: dynamic `GET /manifest.webmanifest` (name = company trade/legal name in the language cookie, else product name).
- Icons: `npm run icons` regenerates `public/icons/*.png` from the built-in vector mark. **To use the company logo:** replace `icon-192.png`, `icon-512.png`, `maskable-512.png` (512 px, logo inside the centre 60 %) and `apple-touch-icon.png` (180 px) with your PNGs and do not re-run the script.
- Install: Chrome/Edge/Android use `beforeinstallprompt`; iOS Safari shows the three manual steps. "Not now" hides the card for 14 days.

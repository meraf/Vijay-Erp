# Changes, December 2026 (speed, Figma look, fixes, demo data)

## Speed
- Web fonts: 630 KB TTF files replaced by small woff2 (Inter 48 KB; Devanagari and Ethiopic load only when that language needs them). TTFs remain only for PDF routes.
- Every request used to make 3 database calls in a row to find the user, roles and permissions. Now one.
- Stock and Batch register screens arrive with their first page of data already loaded (one less round trip to the US).
- PDF fonts are no longer packed into every serverless function (smaller, faster cold starts).
- Dashboard numbers load in parallel. Database connection tuned for Neon.
- vercel.json pins the function region to iad1 (same region as your Neon database, us-east-1).

## Look
- Colours, radii, Inter font, dark sidebar, top bar, language switcher, sync pill, tabs, tables, badges and buttons follow the Figma file. Nothing was removed.
- New dashboard: KPI cards, 14-day production chart, quality queue, plus the existing widgets and a weighbridge-today widget.

## Fixes
- Roles had no permissions on your Neon database (the seed had never run). A deploy now migrates and seeds automatically.
- Duplicate quality permissions were registered twice; de-duplicated.
- New migration 1600 re-adds two foreign keys safely; pending migration 0801 is applied by the deploy.
- Stale tests and missing translations fixed.

## Demo data
Set `SEED_DEMO=1` in Vercel and redeploy, or run `npm run db:demo`. Demo users: dev.admin, dev.manager, dev.supervisor, dev.store-keeper, dev.weighbridge-operator, dev.production, dev.quality-technician, dev.qc-manager, dev.hr, dev.auditor. Shared password `Rebar-Demo-2026-ok` (override with DEMO_PASSWORD). Delete or disable them before real data.
`CONFIRM_RESET=yes npm run db:reset` wipes the database for a fresh start; `npm run smoke` checks every page and list API.

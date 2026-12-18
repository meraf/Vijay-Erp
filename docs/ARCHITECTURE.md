# Architecture

One Next.js application for a rebar plant. It runs on Vercel first and on a plant server later, from the same code. Only environment variables and adapters change.

## Stack
| Layer | Choice |
|---|---|
| App | Next.js 15 (App Router), React 19, TypeScript strict |
| Styling | Tailwind 3.4 with CSS-variable design tokens, Radix primitives, `class-variance-authority` |
| Language | next-intl 4: `en` (default), `hi`, `am`, `om`; messages in `messages/<locale>/<namespace>.json` |
| Data | PostgreSQL, SQL migrations in `db/migrations`, `postgres` driver (`@/db/client`: `db`, `withTx`) |
| Client data | TanStack Query, react-hook-form + zod, IndexedDB outbox (`@/modules/offline/client`) |
| Documents | react-pdf (`@/modules/print/pdf`) and exceljs (`@/modules/reports`) |
| Tests | vitest (logic in node, components in jsdom), testing-library |

## Folder map
```
src/app/[locale]/...      routes (pages, layouts); src/app/api/...  route handlers
src/components/ui/        UI kit (inputs, overlays, feedback), barrel index.ts
src/modules/<module>/     lib/ (pure rules + zod), server/ (services), client/ or components/, and the convention files
src/lib/                  ids (UUIDv7), decimal, hash, format, qr, cn, number-input, registry-types
src/adapters/             storage (local | s3 | vercel-blob), more drivers behind env switches
src/config/env.ts         the one place that reads environment variables
src/generated/            registries built from module convention files (never edit)
src/i18n/generated/       merged message bundles (never edit)
messages/<locale>/        one JSON file per namespace; file name = namespace
db/migrations/            NNNN_name.sql, chapter N owns N00-N99
scripts/                  registries, i18n build/check, migrate, backup/restore, fonts, pdf self-test
```

## Data rules
UUIDv7 ids from `newId()`. UTC timestamps. Quantities are `numeric(18,3)` strings handled with `decimal.js`, never floats. Document numbers only from the server's `allocateNumber()`. Translatable master-data names are `names` jsonb `{en,hi,am,om}` read with `localizedName()`.

## Services and writes
Domain services are framework-free: `fn(tx, input, { actor, now? })` with raw SQL through `sql`, `rows`, `one`, `jsonb` (`src/modules/inventory/server/sql.ts`). `actor = { userId, label, can?(permission) }`. The shared ports in `inventory/server/ports.ts` implement `allocateNumber`, `writeAudit` (hash chain, advisory lock 727275) and `notifyRole`.

Every write route goes through `apiRoute()`: session, permission, zod, idempotency key, audit, and the envelope `{ ok: true, data } | { ok: false, error: { code, params } }`. Module errors (`InventoryError`, `BatchError`, `WeighbridgeError`, `PayrollError`, `FormulaError`) carry `code`, `params` and `status`; the UI translates `<module>.errors.<code>`. Note: `apiRoute`, auth and the app shell are not in the repository yet; the weighbridge, batch and other routes are built on them in the next steps.

Browser writes use `useOfflineMutation` (never a bare `fetch`): the outbox keeps the request on the device and replays it in order when the connection returns.

## Adapters and deployment modes
| Variable | Values | Effect |
|---|---|---|
| `DATABASE_URL` | PostgreSQL URL | Hosted Postgres on Vercel, local Postgres on the server |
| `STORAGE_DRIVER` | `local`, `s3`, `vercel-blob` | Where photos and PDFs live. Default `vercel-blob` when `BLOB_READ_WRITE_TOKEN` is set, else `local` |
| `OCR_DRIVER` | `browser`, `worker` | Plate and weight reading in the browser, or by the LAN OCR worker |
| `NEXT_PUBLIC_DEVICE_GATEWAY_URL` | URL | Cameras, fingerprint terminals: reached by the browser or `services/*`, never by Vercel |
| `APP_ROLE` | `standalone`, `site`, `cloud` | `standalone` one plant, `site` plant that syncs up, `cloud` head office |
| `BUILD_TARGET` | `vercel`, `server` | `server` builds `output: 'standalone'` for `node server.js` or `next start` |

Vercel: stateless functions, read-only disk (only `/tmp`), request bodies about 4.5 MB (photos are JPEG-encoded in the browser to 3.5 MB or less), no background workers, no LAN access, nothing that must stay correct kept in memory. Plant server: same code under `next start` or the standalone output, local disk, local PostgreSQL, OCR worker and device gateway on the LAN.

## Generated registries
Each module may export convention files. `npm run registries` (run automatically before dev, build, test and typecheck) collects them into `src/generated/*.gen.ts`, sorted by module folder name.

| File in `src/modules/<module>/` | Export | Collected as |
|---|---|---|
| `nav.ts` | `nav: NavItem[]` | `navEntries` (menu) |
| `header.ts` | `header: HeaderWidgetDef[]` | `headerEntries` (top bar widgets) |
| `settings.ts` | `settings: SettingDef[]` | `settingsEntries` (admin settings screens) |
| `dashboard.ts` | `dashboard: DashboardWidgetDef[]` | `dashboardEntries` |
| `reports.ts` | `reports: ReportDef[]` | `reportsEntries` |
| `search.ts` | `search: SearchProvider[]` | `searchEntries` (global search) |
| `permissions.ts` | `permissions`, `roleGrants` | `permissionsEntries`, `roleGrantEntries` |

Types are in `src/lib/registry-types.ts`. A module is added to the app by adding files; no central list is edited.

## Internationalisation
`scripts/i18n-build.mjs` merges `messages/<locale>/*.json` into `src/i18n/generated/<locale>.json`; `scripts/i18n-check.mjs` fails on key mismatch, empty values, invalid ICU, different placeholders and untranslated hi/am/om text. Fonts: Noto Sans, Devanagari and Ethiopic via `next/font/local` from `assets/fonts` (`npm run fonts`). `react/jsx-no-literals` forbids visible text in JSX. The terms every translation must use are in `docs/i18n-glossary.md`; doubtful ones are in `docs/i18n-review-needed.md`.

## UI kit
`src/components/ui/index.ts` exports everything. Inputs: Button, IconButton, Input, Textarea, NumberField, Select, Combobox, Checkbox, Switch, RadioGroup, SegmentedControl, FormField, TranslatableInput. Overlays and feedback: Dialog, Sheet (bottom sheet on phones), Popover, Tooltip, Tabs, Badge, StatusPill, Card, Toast/Toaster (`toast()`, `useToast()`), Skeleton, Spinner, ProgressBar, EmptyState, ConfirmDialog and `useConfirm()`. `Providers` (`src/app/[locale]/providers.tsx`) mounts the Toaster and the confirm host. Controls are at least 44 px high, colours come from tokens in `src/styles/globals.css`, dark mode is the `dark` class (cookie `theme`). In development, `/en/dev/ui` shows every component in light and dark, in all four languages; the page returns 404 in production.

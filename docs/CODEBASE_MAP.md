# Codebase map
## Chapter 1 (in progress)
- `@/lib/ids`: newId
- `@/lib/decimal`: dec, add, sub, mul, div, cmp, toDb, DecimalInput
- `@/lib/hash`: sha256Hex, canonicalJson
- `@/lib/format`: formatNumber, formatQuantity, formatCurrency, formatDate, formatDateTime, formatRelative, formatDuration
- `@/config/env`: parseEnv, serverEnv, clientEnv
Decisions: Gregorian calendar and Latin digits in all locales; locales unsupported by Intl fall back to English; plant server needs HTTPS (Web Crypto).

## Chapter 2 (in progress)
- `@/db/client`: db, withTx, closeDb, Tx
- `modules/numbering/lib/template`: scopeKey, isValidTemplate, renderNumber
- `modules/audit/lib/chain`: GENESIS_HASH, hashRecord, findBrokenRecord
- Migrations 0200-0201. `at` in audit_log must be app-supplied (it is hashed). migrate.mjs reads env directly.

## Chapter 3 (in progress)
- Migration 0300. Unit factors live in unit_conversions (to kg, pcs, m); bundle size is per item.
- `modules/masterdata/lib`: localizedName, convertQuantity
- `adapters/storage`: Storage, createLocalStorage, storageKey, assertSafeKey

## Chapter 4 (PARTIAL: engine done, UI and PWA not built)
Blocked on Chapter 1 (Next.js app, UI kit, next-intl, header registry). See CHAPTER_LOG.

Exports, `@/modules/offline/client`:
- Writes: `useOfflineMutation`, `enqueueMutation`, `queueBlobUpload`, `encodeJpegUnder`, `IMAGE_TARGET_BYTES`, `MAX_BLOB_BYTES`, `OfflineError`
- Reads and status: `useRefData`, `useConnectivity`, `useOutbox`, `useSaveState`, `useHeadOfficeStatus`
- Wiring: `useOutboxSync` (mount once), `offlineRuntime()` -> `{ outbox, clearCache, storageUsage }`
- Outbox actions: `outbox.retry|retryAll|edit|discard|exportFailed|resume|setUser|summary`
- `@/modules/offline/lib/save-state`: `deriveSaveState`, `HeadOfficeStatus`
- NOT yet exported: `SaveStateBadge`, `SyncStatusChip`
- Routes: `GET /api/health[?deep=1]`, `GET /api/sync/status`

Contracts for other chapters:
- Ch1: mount `useOutboxSync()` inside the QueryClientProvider. TanStack query keys start with the entity type. A service worker must never cache `/api/health`, `/api/sync/status`, auth, audit, payroll or personal data.
- Ch2 `apiRoute`: answer `{ ok, data }` or `{ ok:false, error:{ code, params } }`. Same `X-Client-Mutation-Id` replays the stored response. While the first request still runs, answer 409 `mutation_in_progress`. Never store 401, 5xx, `mutation_in_progress` or `checksum_mismatch` responses in `client_mutations`.
- Ch2 auth: call `outbox.setUser(userId)` after sign-in and session check, `setUser(null)` on sign-out. Before sign-out, warn if `summary().unsent > 0`.
- Upload routes: multipart POST with `file`, `sha256` and extra fields. Re-hash on the server; answer `{ sha256 }` or 4xx `checksum_mismatch`.
- Ch3: `GET /api/masterdata/snapshot` -> `data: { items, parties, units, settings }` with an `ETag`; honour `If-None-Match` with 304.
- Ch15: `lastSyncedAt` means everything saved on the plant server up to that instant has reached head office.

Decisions:
- A mutation is written to IndexedDB before its first send.
- A rejection shown to a waiting form is not kept in the outbox; background rejections are.
- The mutation id changes only when a definitely rejected item is edited or retried.
- The health probe overrides `navigator.onLine` (server may be on the same PC).
- Without Web Locks, tabs use an atomic IndexedDB lease (not a BroadcastChannel lease).
- `encodeJpegUnder` applies EXIF rotation so the picture looks like the original.
- The offline module has its own fetch transport because `apiFetch` did not exist.

## Chapter 5 (PARTIAL: PDF, Excel and CSV engine done; dialog, viewer and pages not built)
Exports:
- `@/modules/print/server`: `renderPdf(element, PrintOptions)`, `saveGeneratedDocument`, `getGeneratedDocument`, `pdfResponse`, `copyLabels`, `safeFileName`, `contentDisposition`, types `PrintOptions`, `CompanyProfile`, `ImageData`, `Locale`, `Copies`
- `@/modules/print/pdf`: `PdfDocument`, `PdfPage`, `PdfTitle`, `PdfSection`, `PdfKeyValueGrid`, `PdfTable`, `PdfImageGrid`, `PdfBadge`, `PdfSignatureBlock`, `PdfQr`, `PdfWatermark`, `ScriptText`, `pdfT`, `useT`, `useRender`, `registerFonts`, `SelfTestDocument`, `selfTestOptions`
- `@/modules/reports`: `defineReport`, `exportXlsx`, `exportCsv` (both return a Node `Readable`), `renderReportPdf`, `MAX_PDF_ROWS`, `ReportDocument`
- `@/lib/registry-types`: `ReportDef`, `ReportColumn` (Chapter 1 adds its types to this file)
- `@/lib/qr`: `qrPngBuffer`, `qrDataUrl`. `@/lib/hash`: `hashChain`
- NOT yet exported: `PrintDialog`, `PrintButton`, `ReportViewer`
- Table `generated_documents` (migration 0500, append-only)

Contracts for other chapters:
- Ch3: pass `getCompanyProfile()` as `options.company` (shape `CompanyProfile`), print settings as `paper`, `margins`, `copyLabels`, and your `storage` to the document functions.
- Ch2: the caller audits; pass the `apiRoute` transaction as `tx` to `saveGeneratedDocument`.
- Ch1 `next.config.ts`: `serverExternalPackages: ['@react-pdf/renderer', 'exceljs']` if the build cannot bundle them, and `outputFileTracingIncludes: { '/**': ['./assets/fonts/*.ttf', './messages/**/*.json'] }`.
- PDF routes: `runtime = 'nodejs'`, `maxDuration = 60`.

react-pdf 4.9.2 defects worked around (do not undo):
- fontkit's glyph cache made lines lose their last characters in Hindi. Patched in `pdf/fonts.ts`; `print.test.tsx` guards it. Re-check after any react-pdf or fontkit upgrade.
- A `lineHeight` on `<Page>`, or directly on a `render` text, drops the footer. Line height lives in `ScriptText`, with a font size on the same node.

Decisions:
- Printed reports stop at 500 rows (totals cover all rows): 1,000 rows took 19 s.
- Excel number cells above 15 significant digits are written as text.
- Calendar dates are never shifted by time zone; instants are shown in plant time.

## Chapter 6 (PARTIAL: ledger engine, counts, alerts, reports, permissions and translations done; API routes, screens, nav, settings, dashboard and search not built)
Built on the Chapter 2/3/5 tables and libraries that exist in the project. It needs no Next.js code, so it runs and is tested today. Migration `0600_inventory.sql`; schema `src/db/schema/inventory.ts`.

Tables: `stock_movements` (immutable: trigger `forbid_change`), `stock_lots`, `stock_balances` (PK item + `batch_key`; `batch_id` NULL = unbatched stock), `stock_reason_codes` (12 seeded, 4 languages), `stock_count_sessions`, `stock_count_lines`, `stock_alert_rules` (item_id NULL = default rule), `stock_alert_state`. Also adds number format `stock_lot` (LOT-YYYY-NNNNNN). Movement numbers use the existing `stock_movement` format, counts use `stock_count`.

Exports (`@/modules/inventory/server`):
- `postStockMovement(tx, input, ports?) -> { movements, warnings, replayed }`; `postStockMovements(tx, inputs[])` (fixed item order, no deadlocks). Input: `{ kind, itemId, quantity, unit?, direction? (count_adjustment only), partyId, supplierLotNo, lotPicks, batchId, sourceType, sourceId, reasonCodeId, notes, attachments, weighbridgeOverrideReason, actor, occurredAt, clientMutationId, now }`. `actor = { userId, label, can?(permission) }`.
- `getStockOnHand(itemId, { batchId?, tx? })`: `batchId` omitted = all batches; `null` = unbatched only. `listLots(itemId, { onlyOpen = true, batchId?, tx? })`.
- `reverseMovement(tx, movementId, reason, { actor, reasonCodeId?, clientMutationId?, now? })`.
- `assertDispatchable(tx, lines)`, `dispatchGuards` (`dispatch-guard.ts`; Chapter 7 appends the batch-release guard). Throws `InventoryError('dispatch_blocked', { violations })`.
- Counts: `createCountSession, startCount, recordCounts, submitCount, reopenCount, approveCount, cancelCount, getCountSession`.
- `refreshLowStock`, `loadSettings`, `sqlPorts`/`LedgerPorts`, `InventoryError { code, params, status }` (codes translated as `inventory.errors.<code>`).
- Reports (`reports.ts`, exported as `reports` and default): `inventory.current_stock, inventory.movement_history, inventory.lot_register, inventory.count_variance, inventory.low_stock`. Row sources in `server/report-queries.ts`.
- Pure logic in `lib/`: `allocate.ts` (FIFO/explicit), `policy.ts`, `count.ts`, `alerts.ts`, `units.ts` (`toBaseQuantity`), `schema.ts` (zod for forms and routes), `types.ts`, `constants.ts`.

Rules and decisions:
- Every positive movement creates a lot (lot_no from `stock_lot`); every negative one takes from lots FIFO, or from `lotPicks`. A deficit created under policy `warn`/`allow` is covered first by the next receipt, so with policy `deny` the sum of lot remainders always equals the balance.
- An issue spanning several lots becomes one movement per lot (same `group_id`; `client_mutation_id` sits on the first). Split movements are entered in the base unit.
- Settings (table `app_settings`, scope `global`): `inventory.negative_stock_policy` deny|warn|allow (default deny), `inventory.lot_strategy` fifo|explicit, `inventory.scrap_requires_weighbridge` (default true), `inventory.quantity_decimals` 0-3. Missing values fall back to defaults. Scrap receipts need `sourceType: 'weighbridge_transaction'` (Chapter 11 passes it) or `weighbridgeOverrideReason` plus `actor.can('inventory.override_weighbridge')`; the override is audited.
- Count adjustment = counted minus the quantity frozen at start, so movements posted while counting stay in force; `approveCount` returns `drift` for lines whose balance moved. Count adjustments never fail on negative stock (policy `warn`).
- Low-stock alerts: one notification per role per breach (`low_stock:<item>:<episode>:<role>`), minimum = item rule, else item `min_stock`, else default rule; an inactive item rule mutes the item. Notification keys `inventory.alerts.lowStockTitle/Body`, link `/inventory/stock?item=<id>`.
- `server/ports.ts` writes numbers, audit rows (hash chain, advisory lock 727275) and notifications straight into the Chapter 2 tables. Pass other `ports` to use the platform helpers once they exist.
- SQL dates are passed as ISO strings (`${d.toISOString()}::timestamptz`); the shared drizzle client rejects `Date` parameters.
- Tests: `inventory.test.ts` (pure logic, messages), `ledger.db.test.ts` (PostgreSQL, set `PG_TEST_URL`; uses its own schema and drops it).

Namespaces: `inventory` (kinds, types, stockStatus, lotStatus, reports.*, alerts.*, warnings.*, errors.*), `stock_counts` (status, variance), `stock_reasons` (by reason code).
Permissions: `inventory.view, receive, dispatch, adjust, count, count_approve, alerts, reverse, override_weighbridge, settings`. Grants: store_keeper (view, receive, dispatch, count), supervisor (+ adjust, alerts), manager (all), auditor (view).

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

## Chapter 7 (PARTIAL: schema, state machine, issue, output, bundles, labels, trace, guard, reports, permissions and translations done; API routes, screens, nav, settings, dashboard and search registration not built)
Built on the tables and libraries that exist in the project (no Next.js code needed), so it runs and is tested today. Migration `0700_batches.sql`; schema `src/db/schema/batches.ts`.

Tables: `production_batches` (status, heat, shift, `production_date`, `produced_qty_base`, `pieces`, `custom_fields`, `labels_printed`), `batch_consumptions` (one row per issued movement; `qty_kg` is set only when the item's base unit is a mass unit; `source_type/source_id` copied from the lot; reversal columns), `batch_outputs` (one row per "record output"; `weight_kg`, `output_date`, `shift_key`; reversal columns), `batch_bundles` (`bundle_no`, `output_id`, `voided_at`), `batch_status_events` (append-only, trigger `forbid_change`). Deletes on batches, consumptions, outputs and bundles are refused by trigger `batches_forbid_delete`. `stock_movements.batch_id` now has FK `stock_movements_batch_fk` (migration stops with a message if an existing row points at no batch). Migration also switches number format `batch` to `{PREFIX}{YY}{MM}{DD}-{PRODUCT}-{SHIFT}-{SEQ:3}` (daily reset) only if it is still the Chapter 2 default and unused.

Exports (`@/modules/batches/server`):
- `createBatch(tx, { productItemId, plannedQty?, heatNumber?, rollingBatchRef?, shiftKey?, line?, customFields?, notes?, actor, clientMutationId?, now?, timeZone? }) -> BatchWithProduct`; `updateBatchDetails(tx, batchId, patch)`; `getBatch(id, { tx? })`, `getBatchByNumber(no, { tx? })`, `listBatches(filters, { limit, offset, sort, direction, tx? }) -> { rows, total }`, `listBundles`, `listOutputs`, `listConsumptions`, `listStatusEvents`.
- `setBatchStatus(tx, batchId, to, { actor, reason?, ref?, source?: 'user'|'system', now? }) -> { batchId, batchNo, from, to }`. Table in `lib/transitions.ts` (`TRANSITIONS`, `checkTransition`, `allowedTargets`). Flow moves (draft->in_production->awaiting_qc) need no permission. Hold, release, reject and reopen by a person need `actor.can('batches.status_override')` plus a reason; `source: 'system'` (Chapter 8) needs neither. Dispatch statuses are system-only. Errors: `illegal_transition 409`, `system_only 403`, `override_required 403`, `reason_required 422`.
- `issueToBatch(tx, { batchId, lines: [{ itemId, quantity, unit?, lotPicks?, notes? }], actor, clientMutationId?, occurredAt?, now? }) -> { consumptions, warnings, replayed, batchStatus }` and `reverseConsumption(tx, consumptionId, reason, { actor, ... })`.
- `recordOutput(tx, { batchId, quantity, unit = 'kg', pieces, bundles?: { mode: 'generate', count, piecesPerBundle, lengthM? } | { mode: 'manual', bundles: [{ pieces, weightKg?, lengthM? }] }, completeBatch = true, notes?, actor, clientMutationId?, ... }) -> { output, bundles, movementNumber, warnings, batchStatus, replayed }` and `reverseOutput(tx, outputId, reason, { actor, ... })`.
- `getBatchTrace(batchId, { tx? })`, `getLotTrace({ lotId } | { lotNo } | { weighbridgeTransactionId }, { tx? })`, `resolveSourceLink(type, id, existingRoutes?)`, `parseLabelCode(text)`.
- Labels: `loadLabelData(tx, { batchId, batch?, bundles?: 'all' | ids }, { locale, timeZone, company })`, `renderLabelsPdf(labels, size, { locale, timeZone })`, `renderLabelsZpl(labels, size, dpi?)`, `labelSize(tx)`, `markLabelsPrinted(tx, { batchId, batch?, bundleIds? }, { actor })`.
- `syncDispatchStatus(tx, batchIds, { actor })`, `shippedQuantity`, `batchReleaseGuard`, settings `loadBatchSettings` / `saveBatchSettings`, `searchBatches(query, { locale })`, `getTodayOutput()`, `getHeldBatches()`.
- Tables for other chapters: `productionBatches, batchConsumptions, batchOutputs, batchBundles, batchStatusEvents` (`@/db/schema/batches`).
- Pure logic in `lib/`: `transitions`, `maths` (`planBundles`, `allocateWeights`, `yieldPercent`, `toKg`), `shifts` (`resolveShift`, `validateShifts`, `plantDate`), `custom-fields`, `label`, `zpl` (`buildZpl`, `escapeZplField`, `toAscii`), `source-links`, `trace-types`, `trace-graph` (`buildBatchTree`, `buildLotTree`, `buildBatchFlow`), `schema` (zod).
- Numbering extension, new files only (the Chapter 2 renderer is untouched): `numbering/lib/context-tokens.ts` (`isValidContextTemplate`, `renderContextNumber`, `sanitizeContextValue`) and `numbering/server/allocate-context.ts` (`allocateContextNumber(tx, key, at, { product, shift }, timeZone?)`). Batch numbers MUST be allocated with `allocateContextNumber`; the plain allocator would leave `{PRODUCT}` unrendered. Bundle numbers use the plain format `bundle` (`ports.allocateNumber`).

Integration edits: `inventory/server/dispatch-guard.ts` registers `batchReleaseGuard` in `dispatchGuards` and exports `afterDispatch(tx, movements, { actor })`; `inventory/server/index.ts` re-exports `afterDispatch` and `PostedMovementRef`.

Rules and decisions:
- Issue movements are posted with `batchId: null` (they draw from the unbatched raw/scrap stock) and linked to the batch by `sourceType 'production_batch'`, `sourceId = batch id`; the link that matters for tracing is `batch_consumptions.stock_movement_id`. Ledger `batch_id` stays the stock partition: only `production_output` and finished-product `dispatch` carry it. This avoided editing the Chapter 6 ledger. An issue that no lot covers (negative stock allowed by policy) is refused (`stock_not_traceable`).
- Output is entered as a weight in a mass unit and pieces. Bundles add up exactly to the output (pieces and kg; the last bundle takes the rounding remainder). Output needs issued material unless `batches.require_consumption_before_output` is off. `completeBatch: false` keeps the batch open for more output.
- Corrections are reversals with a reason, only while status is draft, in_production, awaiting_qc or on_hold. Reversing the last output of an `awaiting_qc` batch returns it to `in_production` (system source, ref `output_reversed`).
- Dispatch: guard `batch_release` blocks a finished-product line unless its batch is `released` or `partially_dispatched` (`batch_not_released`), blocks batch-tracked finished items without a batch (`batch_required`), and a batch of another product (`batch_item_mismatch`). Violation codes are translated as `batches.errors.<code>`. After posting a dispatch or its reversal, callers run `afterDispatch` in the same transaction: shipped = dispatches minus reversed dispatches; nothing shipped -> `released`; stock left -> `partially_dispatched`; none left -> `dispatched`.
- Settings (`app_settings`, global): `batches.shifts` (array of `{ key 1-4 A-Z0-9, names, start, end }`; end <= start runs past midnight; equal = all day; default one all-day shift `A`), `batches.label` (`{ widthMm, heightMm }`, 40-210, default 100x150), `batches.custom_fields` (`{ [productItemId]: [{ key, type text|number|date, names, required }] }`, max 12), `batches.allow_manual_lots` (default true), `batches.require_consumption_before_output` (default true). Invalid values fall back to defaults; `saveBatchSettings` validates and audits.
- A night shift after midnight belongs to the date it started (`production_date`, `output_date`).
- Label QR payloads: `RBR:B:<batch no>` and `RBR:D:<bundle no>`. ZPL captions are fixed English (`ZPL_CAPTIONS`) because a ZPL printer draws ASCII only; load the labels with locale `en` for ZPL and show `labels.zplNote` next to the option.
- Tests: `batches.test.ts` (pure logic, messages), `labels.test.tsx` (PDF pages), `batches.db.test.ts` (PostgreSQL, set `PG_TEST_URL`).

Namespaces: `batches` (status, eventSource, errors, customField, settings, dashboard, search, reports.*), `labels` (title, fields, formats, zplNote), `trace` (groups, nodes, sources, reversed).
Permissions: `batches.view, create, issue, output, labels, trace, status_override`. Grants: store_keeper (view, issue), supervisor (view, create, issue, output, labels, trace), manager (all), auditor (view, trace).
Reports (`reports.ts`): `batches.daily_output, batches.stock_by_batch, batches.register, batches.consumption, batches.yield`.

## Chapter 10: OCR and evidence (PARTIAL: data model and pure logic)
- Migration 1000_ocr.sql, `db/schema/ocr.ts`: evidence_images, ocr_readings, ocr_confirmations (append-only).
- `@/modules/ocr/lib`: PLATE_PRESETS, cleanPlate, normalizePlate, rankPlateCandidates, platesAgree, checkPlatesAgree, checkWeightPlausible, checkNetWeight, needsVerification.
- Decision: a plate pattern's `examples` define which positions are letters or digits.

## Chapter 11: Weighbridge capture and close (PARTIAL: rules, services, data, translations)
- Migration `1100_weighbridge.sql`, `db/schema/weighbridge.ts`: `vehicles`, `drivers`, `weighbridge_transactions`, `weighbridge_passes`, `weighbridge_pass_images`, `weighbridge_allocations`, `weighbridge_events` (append-only), `weighbridge_stock_links`. Closed or cancelled visits and their children are frozen by triggers; nothing is ever deleted. One partial unique index allows a vehicle only one visit in status `arrival_done`.
- `@/modules/weighbridge/lib` (pure): `netWeight`, `formulaOf`, `WEIGHT_ROLES` (net-weight.ts); `checkPass`, `canClose`, `canCancel`, `allowedActions`, `isFinal` (status.ts); `matchOpenTransaction`, `plateKey`, `plateDifference` (match.ts); `evaluatePassFlags`, `evaluateNetFlags`, `mergeResolutions`, `resolveFlags`, `unresolvedBlocking`, `flagKey` (flags.ts); `checkAllocations` (allocation.ts); `requiredSlots`, `checkRequiredSlots`, `purposesOrDefault` (slots.ts); `planStock` (stock-plan.ts); `deriveStep`, `STEP_NUMBER` (flow.ts); `weighbridgeSettingsSchema`, `DEFAULT_WEIGHBRIDGE_SETTINGS`, `WEIGHBRIDGE_SETTING_KEYS` (settings.ts); zod `openSchema, passSchema, imageSchema, verifySchema, overrideSchema, cancelSchema, closeSchema, detailsSchema, vehicleSchema, driverSchema` (schema.ts); constants, `WeighbridgeError`, `PERMISSION`, `SOURCE_TYPE`, `NOT_OVERRIDABLE` (constants.ts).
- `@/modules/weighbridge/server` (index.ts), every function takes the transaction as first argument and `{ actor, now? }`: `openTransaction`, `updateDetails`, `cancelTransaction`, `recordPass`, `verifyPass`, `overrideFlags`, `closeTransaction`, `getTransaction`, `getReportData` (same shape, for Chapter 12), `listTransactions`, `listOnSite`, `matchOnSite`, `getTodaySummary`, `searchWeighbridge`, `loadWeighbridgeSettings`, `saveWeighbridgeSettings`, `listVehicles`, `getVehicle`, `saveVehicle`, `ensureVehicle`, `listDrivers`, `saveDriver`, `afterCloseHooks`, `stockBookkeeping`.
- `hooks.ts`: `afterCloseHooks: AfterCloseHook[]` run in order inside the close transaction after stock is posted; `{ key, run(ctx) }` with `ctx = { tx, transactionId, reportNo, type, netKg, movements, actor, now, ports }`. Chapter 11 registers only `stockBookkeeping`. Chapter 12 appends its report hook here.
- Rules: buying net = gross at arrival (loaded) - tare at departure (empty); selling net = gross at departure (loaded) - tare at arrival (empty). Buying brings in `raw_material` or `scrap`; selling sends out `scrap`, `raw_material` or `finished_product`. Parties: buying needs supplier or both, selling customer or both.
- Close posts through `postStockMovement` with `sourceType 'weighbridge_transaction'`, `sourceId` = transaction id, `clientMutationId = deriveMutationId('wb-close:<id>', i)`. Buy: one receipt, **lot number = report number** (also `supplier_lot_no`), occurred at the arrival pass time. Sell: dispatch at the departure pass time; scrap or raw material one line, finished product one line per allocation against its batch after `assertDispatchable`, then `afterDispatch`. Dispatch uses the allocated weights. Allocations must sum to the net within `weighbridge.allocation_tolerance_kg` (default 5).
- Flags: `plates_disagree`, `plate_changed`, `weight_implausible`, `net_zero`, `gross_below_tare`, `missing_image` (blocking per setting `weighbridge.block_close`) and information flags `manual_weight`, `weight_corrected`. An override is kept only while the finding is exactly the same; a changed weight or plate needs a new override. Decisions: `gross_below_tare` can never be overridden (correct a weight); a negative net never closes; a zero net with an override closes with no stock effect.
- Pictures: a required slot (minimum: scale display + one plate camera; all four when `require_all_slots`) must have a picture or a recorded reason; with a reason the pass is saved and flagged `missing_image` so a broken camera never blocks the queue.
- Idempotency: the client supplies visit and pass ids (`newId()`); the same id again returns the saved row with `replayed: true`; closing a closed visit returns its first result. The report number is allocated at open (`allocateNumber('weighbridge_report')`).
- Permissions are checked inside the services through `actor.can` (no `can` means no permission): `weighbridge.view, operate, close, cancel, override, manual_weight, settings`. Grants: store_keeper (view, operate, close, manual_weight), supervisor (+ cancel, override), manager (all), auditor (view).
- Settings keys (`app_settings`, scope global): `weighbridge.require_all_slots, require_minimum_slots, allocation_tolerance_kg, allow_manual_weight, min_weight_kg, max_weight_kg, plate_threshold, block_close, auto_fullscreen`.
- The database driver returns timestamps as text; use `toDate()` from `server/common.ts` before passing one to the ledger or `Intl`.
- Edited existing file: `inventory/server/ledger.ts` gained optional `lotNo` on `PostMovementInput` (receipts only; used instead of drawing a `stock_lot` number, so there is no gap in that sequence).
- Tests: `weighbridge.test.ts` (pure), `messages.test.ts` (parity, placeholders, ICU, every error code translated), `weighbridge.db.test.ts` (PostgreSQL, `PG_TEST_URL`).
Namespaces: `weighbridge` (nav, type, status, kind, slot, camera, source, verification, weight, formula, steps, actions, fields, hints, match, onSite, flags, allocations, review, cancel, list, columns, detail, events, summary, dashboard, search, settings, errors), `vehicles` (vehicle fields, types, drivers).

## Chapter 12: Weighbridge reports, print, history, integrity (PARTIAL: integrity check only)
- `verifyEvidenceIntegrity(scope, { actor, storage, tx? })` from `@/modules/weighbridge/server`; scope is `{ transactionId }` or `{ from, to }` on `opened_at`. Pure check: `checkEvidence` in `lib/integrity.ts`.
- Decision: the caller passes the storage adapter (no adapter factory exists yet). New permission `weighbridge.integrity` (manager, auditor). No migration.

## Chapter 13 (partial)
- `@/modules/attendance/lib/engine`: computeDay, Punch, Rules, DayInput, Flag. Pure; caller supplies shift and night windows as epoch ms and assigns punches to work dates.
- `db/migrations/1300_attendance.sql`: append-only `attendance_punches` (trigger; only approval fields and a first-time employee_id may change).

## Chapter 14 (partial)
- `@/modules/payroll/lib/engine`: computePay, pickEffective, blockingDays, PayrollError, PayInput, PayComponent.
- `db/migrations/1400_payroll.sql`: payroll tables and lock triggers. Not yet run against Postgres.

## Chapter 16 exports
`scripts/lib/backup-core.mjs`: encryptFile, decryptFile, manifest, selectExpired, pgEnv, run.

## Chapter 17 exports
`@/modules/dashboard/lib/compose`: composeWidgets, Layout. `@/modules/dashboard/lib/search`: rankHits, searchAll, SearchHit. `@/modules/notifications/lib/preferences`: isQuiet, isListed, showsDesktop, NotificationPreferences.

## Step 01a: Next.js toolchain, four-language routing, fonts, first pages
- Toolchain: `next` 15.5.7, `next-intl` 4.3.4, Tailwind 3.4.17, Radix primitives, `react-hook-form`, ESLint 9 flat config (`eslint.config.mjs`, `react/jsx-no-literals` with `noStrings` on `src/**/*.tsx`). Scripts: `dev build start lint registries i18n:build i18n:check`; `predev/prebuild/pretest/pretypecheck` run `registries` then `i18n:build`.
- `next.config.ts`: next-intl plugin (`src/i18n/request.ts`), `BUILD_TARGET=server` gives `output: 'standalone'`, `serverExternalPackages` (react-pdf, exceljs, postgres), fonts and messages traced into every route, security headers (no service worker yet).
- i18n: `@/i18n/routing` (`routing`, `locales`, `defaultLocale`, `AppLocale`), `@/i18n/navigation` (`Link`, `redirect`, `usePathname`, `useRouter`, `getPathname`), `src/middleware.ts` (prefix always, `NEXT_LOCALE` cookie, skips `api`, `_next` and files with an extension). Messages come from `src/i18n/generated/<locale>.json` (built from `messages/<locale>/<namespace>.json`; file name = namespace). Never hand-edit generated files.
- `scripts/lib/i18n-core.mjs`: `loadMessages, flatten, checkMessages, placeholders, needsNoTranslation, LOCALES`. `i18n-check` rules: key parity, no empty values, ICU validity, equal placeholder sets, `hi`/`am` must contain their script, `om` must differ from `en` (units, codes, language names and `shell.productName` are allowed).
- `scripts/build-registries.mjs` is the minimal version: writes empty `src/generated/{nav,header,settings,dashboard,search}.gen.ts` (exports `<name>Entries`). Step 01b replaces it with the real collector.
- Fonts: `@/app/fonts` (`notoSans`, `notoDevanagari`, `notoEthiopic`, `fontVariables`) via `next/font/local` from `assets/fonts`; only Latin is preloaded. `src/styles/globals.css` sets `--font-script` per `html[lang]` (hi: Devanagari then Latin, am: Ethiopic then Latin) and the light/dark colour channels used by `tailwind.config.ts`.
- App: `src/app/layout.tsx` (pass-through), `src/app/[locale]/layout.tsx` (html lang, theme class from the `theme` cookie, `NextIntlClientProvider`, TanStack `Providers`), `[locale]/page.tsx` (product name, language, `APP_ROLE`, `BUILD_TARGET`, language links), `[locale]/not-found.tsx` + `[...rest]` catch-all, `src/app/not-found.tsx`. Helper `@/lib/cn`.
- Namespaces added in 4 languages: `common` (184 keys: actions, states, validation, pagination, empty, loading, errorState, table, units, time, fields, confirm, misc), `nav` (`groups.*`), `errors` (nine generic API codes), `shell`, `lang`.
- Tests: `scripts/lib/i18n-core.test.mjs`, `src/i18n/routing.test.ts`.

## Step 01b (Fix 01 part 2 of 3): registries, design tokens, UI kit A
- `scripts/build-registries.mjs` + `scripts/lib/registries-core.mjs`: collect `src/modules/*/{nav,header,settings,dashboard,reports,search,permissions}.ts` into `src/generated/*.gen.ts` (`navEntries`, `headerEntries`, `settingsEntries`, `dashboardEntries`, `reportsEntries`, `searchEntries`, `permissionsEntries`, `roleGrantEntries`). A module exports a named array (`nav`, `header`, ...) or a default.
- `src/lib/registry-types.ts`: added `NavItem`, `HeaderWidgetDef`, `SettingDef`, `DashboardWidgetDef`, `DashboardContext`, `SearchProvider`, `SearchHit`, `PermissionDef` (existing report types unchanged).
- Tokens: CSS variables in `src/styles/globals.css` (light, dark, `[data-density='compact']`), mapped in `tailwind.config.ts` (`primary`, `accent`, `success`, `warning`, `danger`, `surface`, `h-control`, `min-h-touch`).
- `src/components/ui/`: Button, IconButton, Input, Textarea, NumberField, Select, Combobox, Checkbox, Switch, RadioGroup, SegmentedControl, FormField, TranslatableInput (barrel `index.ts`). FormField error = i18n code (`ui.validation.required` full key, or bare code under `errors.`). `src/lib/number-input.ts` holds the decimal string logic.
- Tests: component tests use `// @vitest-environment jsdom` and `renderWithIntl` from `src/test/render.tsx`.

## Step 01c (Fix 01 part 3 of 3): UI kit A (overlays and feedback), gallery, docs
- `src/components/ui/` added: `Dialog` (`Dialog, DialogTrigger, DialogClose, DialogContent{size,hideClose}, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription`), `Sheet` (`side` = `right | left | bottom | auto`; `auto` is a bottom sheet on phones and a side panel from `sm`), `Popover`, `Tooltip` (`<Tooltip content>child</Tooltip>`, `TooltipProvider`), `Tabs`, `Badge`, `StatusPill` (`tone`: success, warning, danger, info, neutral), `Card*`, `Toast.tsx` (`Toaster`) with `use-toast.ts` (`toast(input)`, `useToast()`, `dismissToast`, `dismissAllToasts`), `Skeleton`, `Spinner`, `ProgressBar` (omit `value` for indeterminate), `EmptyState`, `ConfirmDialog` (controlled) plus `ConfirmProvider` and `useConfirm()` (`await confirm({ title, description, tone })` resolves true or false). Shared: `overlay-parts.tsx`. All exported from `index.ts`.
- Edited `src/app/[locale]/providers.tsx`: now mounts `ConfirmProvider` and `Toaster` around the children so any screen can call `toast()` and `useConfirm()`.
- `messages/*/ui.json` gained `overlay.close`, `toast.dismiss`, `toast.region`, `confirm.*`, `spinner.loading`; new namespace `gallery` (developer page text).
- Gallery: `src/app/[locale]/dev/ui/{page,gallery}.tsx`, 404 when `NODE_ENV=production`; language links, light/dark switch (sets the `theme` cookie), every component from 01b and 01c.
- Docs: `ARCHITECTURE.md`, `CONVENTIONS.md` (how to add a module and a screen), `README.md` (repository root), `i18n-glossary.md` (now about 195 terms), `i18n-review-needed.md`.
- Tests: `Dialog.test.tsx` (Dialog and Sheet), `Tabs.test.tsx`, `Toast.test.tsx`, `ConfirmDialog.test.tsx`.

## Step 02 (Fix 02 part 1 of 3): platform services, auth core, `apiRoute`, role grants
Exports:
- `@/modules/audit/server`: `writeAudit(tx, entry)` (hash chain, advisory lock 727275, optional `ip`), `verifyAuditChain(executor, { pageSize })` -> `{ ok, checked, brokenId }`, `AUDIT_LOCK`, type `AuditEntry`
- `@/modules/numbering/server`: `allocateNumber(tx, key, at?)`, `previewNumber(tx, key, at?)`
- `@/modules/notifications/server`: `createNotification` (one user), `notifyRole`, `listNotifications`, `countUnread`, `markRead`, `markAllRead`, types `Recipient`, `RoleNotification`
- `@/modules/inventory/server/ports`: `sqlPorts` now delegates to the three helpers above (single implementation)
- `@/modules/auth/lib`: `checkPassword` (policy, 200+ common passwords), `afterFailure`/`isLocked`, `isTrustedOrigin`, `newSessionToken`/`hashSessionToken`/`constantTimeEqual`, `SYSTEM_ROLES`/`landingFor`/`grantsFor`, `can`, `resolveAuthSettings` + `AUTH_SETTING_KEYS`, type `SessionUser`
- `@/modules/auth/server`: `signIn` (returns a result, never throws for bad credentials), `signOut`, `setPassword`, `changePassword`, `userFromToken`, `userFromRequest`, `getCurrentUser`/`requireUser`/`requirePermission` (throw `AppError` 401/403), `setSessionCookie`/`clearSessionCookie`, `loadUserPermissions`, `createSession`/`revokeSession`/`revokeUserSessions`, `loadAuthSettings`, `syncRolesAndPermissions(tx, { permissions, grants })`
- `@/lib/api/route`: `apiRoute(options, handler)`, `ok`, `fail`; `@/lib/api/errors`: `AppError`, `mapError`; `@/lib/api/client`: `apiFetch`, `ApiError`, `UNAUTHORIZED_EVENT`; `@/lib/api/{idempotency,rate-limit,log}`
- Migration `0202_rate_limits.sql`. New dependency `bcryptjs` 3.0.2 (run `npm install`).

Contracts:
- Handler context: `{ request, user, actor:{userId,label,can}, body, query, params, tx, now, ip, requestId, mutationId }`. With `withTx: true` the idempotent answer is stored inside the same transaction as the work.
- Settings (app_settings, global): `auth.password_min_length` 10, `auth.max_failed_attempts` 5, `auth.lockout_minutes` 15, `auth.session_idle_hours` 12, `auth.login_attempts_per_minute` 10 (read by the sign-in route in part 2).
- Cookie `__Host-rebar_session` (Secure) only in production with an https `PUBLIC_BASE_URL`; otherwise `rebar_session` without Secure, so a plant server on http still works.
- `roleGrants` of inventory, batches and weighbridge now cover all ten roles per the product table (store_keeper no longer holds weighbridge permissions). Later modules must do the same.
- `syncRolesAndPermissions` is additive: a new role gets all its grants; an existing role only gets grants for permissions that are new in code.
- Error codes added to `errors` namespace (4 languages). Role names live in `roles.names` (`SYSTEM_ROLES`).

## Step 03 (Fix 02 part 2 of 3): sign-in, setup, roles, permissions, seed
Exports and files:
- `@/modules/auth/roles` (public entry) and `lib/roles.ts`: `SYSTEM_ROLES` (ten roles, 4-language names, landing pages), `landingFor(roles | { roles, permissions })`, `resolveLanding(subject, builtPaths)`, `ACCOUNT_PATH`, `LANDING_PERMISSIONS`. `@/modules/auth/server/landing`: `landingPath(subject)` = landing page once it exists in the navigation registry, else `/account`.
- `@/modules/auth/permissions.ts`: 48 permission keys (auth, users, roles, audit, notifications, numbering, system, masterdata, settings, print, reports, dashboard, cameras, ocr, quality, attendance, hr, payroll, sync) and `roleGrants` for the nine non-admin roles. Inventory, batches and weighbridge `permissions.ts` were completed in Step 02.
- `@/modules/auth/server`: `routes.ts` (`loginRoute`, `logoutRoute`, `sessionRoute`, `changePasswordRoute`, `setupRoute`), `setup.ts` (`needsSetup`, `createFirstAdmin`), `guard.ts` (`pageAccess({ locale, path, permission | anyOf })` for protected server pages: redirects to sign-in or change-password, returns `{ ok:false }` so the page renders `<ForbiddenView />`).
- Routes: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, `POST /api/auth/change-password`, `POST /api/auth/setup`. None is queued offline (they use `apiFetch`, not the outbox).
- Pages: `/[locale]/login`, `/[locale]/setup` (only while no user exists; optional `SETUP_TOKEN` env asks for a code), `/[locale]/change-password`, `/[locale]/account`, `/[locale]` (redirects to the landing page). `middleware.ts` sends visitors without a session cookie to sign-in and keeps `/login`, `/setup`, `/verify`, `/offline` and `/api/*` outside the redirect.
- Components in `modules/auth/components`: `AuthShell`, `LoginForm`, `SetupForm`, `ChangePasswordForm`, `PasswordField`, `SignOutButton`, `FormAlert`, `ForbiddenView`, `NoAccessView`, `useApiErrorText`.
- `npm run db:seed` (`scripts/seed.mjs`): upserts permissions and roles; default grants only for permissions that are new, so UI changes survive; never touches users.
- Messages: namespaces `auth`, `roles`, `permissions`; `errors` additions (setup and login codes).
Contracts:
- Every protected server page starts with `pageAccess(...)`; every API route uses `apiRoute` with `permission`/`anyOf`.
- A module's nav entry (`nav.ts`) for its landing path (for example `/weighbridge`) switches that role from the account page to its own landing page.
- First run: open `/en/setup`, create the administrator; `npm run db:seed` is optional because setup seeds roles too.

## Step 04 (Fix 02 part 3): auth client, cleanup, checks
- `@/modules/auth/client`: `AuthProvider` (mounted by `AuthBoundary` in `src/app/[locale]/layout.tsx`), `useSessionUser`, `useCan(permission | rule)`, `PermissionGate`, `useRefreshSession`, `useSignOut`, pure `allows`, `hasUnsentWork`.
- Outbox contract done: `outbox.setUser(id)` after login and whenever the session user changes, `setUser(null)` on sign-out or a 401 (`rebar:unauthorized`); sign-out asks first when `summary().unsent > 0` (texts `sync.confirm.logoutTitle/Body`).
- `cleanupAuthData(executor, now)` in `auth/server/cleanup.ts`; route `/api/auth/cleanup` (GET/POST, `CRON_SECRET`); `/api/auth/check?permission=` (200/403); `vercel.json` cron daily 03:00 UTC.
- `isCronAuthorized`, `safeEqual` in `auth/lib/cron-secret.ts`.

## Step 05 - UI kit B (`src/components/ui`)
- `DataTable<T>` (`DataColumn<T>`): `manual` = server-driven (`sort/onSortChange`, `page/pageSize/total`); otherwise sorts and pages `rows` itself. `layout="auto"` shows cards under 640 px. Use `sortType: 'decimal'` for quantity strings.
- `table-logic.ts` (`nextSort`, `sortRows`, `paginate`, `pageWindow`, `toCsv`), `datetime-logic.ts` (`isoToLocalInput`, `localInputToIso`, `todayInZone`), `file-logic.ts` (`validateFiles`, `formatBytes`), `viewer-logic.ts`.
- `DateTimeField` value is a UTC ISO string shown in the `timeZone` prop or the next-intl time zone; `DateField` value is `YYYY-MM-DD`.
- `LanguageSwitcher` uses `@/i18n/navigation`; `ThemeToggle` writes the `theme` cookie read by the layout's first-paint script.
- All new strings live in the `ui` namespace.

## Step 06 - UI kit B / role-based app shell
- `src/app/[locale]/(app)/layout.tsx`: server layout for signed-in pages (redirects to login / change-password).
- `src/components/layout/`: `AppShell`, `Sidebar` (collapsible, remembered), `MobileNav` (drawer + `BottomBar` quick-bar), `TopBar` (breadcrumb, `header.gen` widgets, language, theme), `UserMenu`, `ShellLanguageSwitcher`, `NavList`, `nav-logic.ts` (+ test).
- `PATCH /api/auth/locale` (`auth/server/locale-route.ts`) saves `users.locale`.
- Namespace `layout` in 4 languages. `/[locale]` landing logic unchanged (falls back to /account until the landing page exists).

## Step 07 - App shell completed (Fix 03 part 3)
- `src/modules/dashboard/nav.ts` (Dashboard, `dashboard.view`), `lib/getting-started.ts` (`gettingStarted`, `WIDGET_SPAN`), `components/GettingStarted.tsx`.
- Page `/[locale]/dashboard` (`(app)/dashboard/page.tsx`): `pageAccess` with `dashboard.view`, widgets from `dashboard.gen` through `composeWidgets` (each widget loaded in isolation; a failing one shows a translated error), else a role-aware "Getting started" checklist of real links (account page, then the screens the user's nav allows).
- In-shell states: `ForbiddenPanel` (server, 403), `ErrorPanel` + `(app)/error.tsx` and `[locale]/error.tsx`, `(app)/loading.tsx`. Shell additions: `ShellBanners` (session-expired + offline/server-unreachable with queued count), `RouteAnnouncer` (focus to `#main` and live-region announcement on navigation). `AppShell` mounts them.
- `AuthProvider` change: a 401 on a signed-in page no longer redirects at once; it sets `expired` (`useSessionExpired()`), keeps the page and unsent work, stops the outbox sending until the next sign-in. On public pages the old redirect stays.
- Messages: new namespace `dashboard`; `nav.dashboard`; `shell.{error,loading,session,offline,route}` in 4 languages.
- `npm run dev:users` (`scripts/dev-users.mjs`): one demo user per system role (`dev.<role>`), refuses production and non-local databases.
- Tests: `components/layout/shell-roles.test.ts` (nav per role with the real grants, bottom bar, landing redirect, checklist).

## Step 08 (Fix 04 part 1 of 3) - users, roles, profile
Files (all under `src/modules/auth` unless noted):
- `lib/admin-schemas.ts` (zod for users, roles, profile; `ROLE_KEY_PATTERN`, `userListQuery`), `lib/admin-rules.ts` (`suggestRoleKey`, `generateTemporaryPassword(random)`, `diffPermissions`, `ungrantable`, `groupPermissions`, `guardUserChange`, `RESERVED_ROLE_KEYS`), `lib/matrix-logic.ts` (`groupState`, `toggleGroup`, `toggleKey`, `filterGroups`, `changeCount`), `lib/admin-types.ts` (client-side row types).
- `server/admin.ts`: services `listUsers`, `getUser`, `createUser`, `updateUser`, `setUserActive`, `setUserRoles`, `resetUserPassword`, `forceLogout`, `listRoles`, `listPermissions`, `getRole`, `createRole`, `updateRole`, `deleteRole`, `setRolePermissions`, `getProfile`, `updateProfile`, `secureRandomInt`; type `AdminCtx`. All audited (`users.*`, `roles.*`), user changes serialised by advisory lock 727276.
- `server/admin-routes.ts` and route files: `GET/POST /api/users`, `GET/PATCH /api/users/[id]`, `PUT /api/users/[id]/active`, `PUT /api/users/[id]/roles`, `POST /api/users/[id]/reset-password`, `POST /api/users/[id]/logout`, `GET/POST /api/roles`, `GET/PATCH/DELETE /api/roles/[key]`, `PUT /api/roles/[key]/permissions`, `GET /api/permissions`, `GET/PATCH /api/me`, `POST /api/me/password`.
- Screens: `/[locale]/admin/users` (`users.view`), `/admin/roles` (`roles.view`), `/admin/profile` (any signed-in user). Components in `components/admin/`. `nav.ts` adds Users and Roles to the Administration group. `UserMenu` "Profile" now links to `/admin/profile` (edited file `src/components/layout/UserMenu.tsx`).
- Messages: new namespace `users`; `roles` extended (`page`, `form`, `matrix`, `actions`, `confirm`, `toast`); `nav.users`, `nav.roles`; 14 new error codes in `errors`. All four languages.
Contracts:
- Temporary passwords (create user, reset) are returned once; those two routes are `idempotent: false` so no answer containing a password is stored.
- Safety rules: nobody deactivates themselves or removes their own admin role; the last active administrator cannot be removed or deactivated; only administrators change administrators or give the `admin` role; a non-administrator can only give permissions they hold. System roles keep their names (editable grants, except `admin`); roles with users cannot be deleted. Activating a user also clears a lockout.
- Role keys `page, matrix, form, list, actions, confirm, toast` are reserved (they are message groups of the `roles` namespace).

## Step 09 (Fix 04 part 2 of 3) - audit trail
Files (under `src/modules/audit` unless noted):
- `lib/audit-query.ts` (zod `auditFilterSchema`, `auditListQuery`, `rangeBounds`, `escapeLike`, `nextCursor`, `redactSecrets`), `lib/audit-csv.ts` (`csvCell` with formula guard, `auditCsvHeader/Line/Name`), `lib/audit-range.ts` (`dayRangeToIso`, plant time zone), `lib/diff.ts` (`diffJson`, `leafName`, `formatValue`).
- `server/query.ts` (`listAudit` keyset by `seq`, `streamAudit` pages of 500, `auditFacets`, `auditWhere`), `server/routes.ts`.
- Routes: `GET /api/audit` (`audit.view`; filters from, to, user, entityType, entityId, action, q; `cursor`, `limit` max 100; answer `{ rows, nextCursor }`), `GET /api/audit/facets` (`audit.view`), `POST /api/audit/verify` (`audit.verify`; answer `{ ok, checked, brokenId, brokenSeq, verifiedAt }`; writes an `audit.verify` row), `GET /api/audit/export` (`audit.export`; streamed UTF-8 CSV with BOM; writes an `audit.export` row).
- Screen `/[locale]/audit` (`audit.view`, landing of the auditor role): `components/AuditScreen.tsx`, `AuditSheet.tsx` (before/after diff with translated field names from `audit.fields.*`, raw JSON), `audit-client.ts`. `nav.ts` adds the item to Administration.
- Messages: new namespace `audit`; `nav.audit` (4 languages).
Contracts:
- API answers hide values of secret-looking keys (`redactSecrets`); the stored rows and the hash chain are untouched.
- Defect fixed: `verifyAuditChain` ordered by `seq` while also selecting `seq::text AS seq`; PostgreSQL then sorts by the text alias, so a log of 10+ rows could be read out of order and reported as broken. It now orders by `audit_log.seq`.
- New action names `audit.verify` and `audit.export` (entity `audit`, id `log`).

## Step 10 (Fix 04 part 3 of 3) - notifications bell and page, audit action names
Files (under `src/modules/notifications` unless noted):
- `lib/notification-view.ts` (`messageValues` turns stored `params` into ICU values, `names` -> `name` in the reader's language, decimal text trimmed; `safeLink`, `badgeText`, `isMessageKey`), `lib/notification-schemas.ts` (zod list query, `markReadBody`).
- `server/query.ts` (`listNotificationPage`: filters status/severity, page, total, unread), `server/routes.ts`; platform helpers in `server/index.ts` are unchanged.
- Routes (any signed-in user, no extra permission; each user sees rows addressed to them or to one of their roles): `GET /api/notifications?status=&severity=&page=&pageSize=` -> `{ rows, total, unread }`, `GET /api/notifications/unread-count`, `POST /api/notifications/read { ids }`, `POST /api/notifications/read-all`.
- `header.ts` registers `NotificationBell` (collected into `header.gen.ts`): unread badge polled every 30 s and on focus, popover with the latest 8, mark all read, link to `/[locale]/notifications`.
- Page `/[locale]/notifications` (`NotificationsScreen`): status and importance filters, pagination, cards on phones.
- Titles and bodies are rendered from `titleKey/bodyKey/params` in the reader's language (`useNotificationText`); an unknown key shows `notifications.unknownTitle/Body`. `inventory.alerts.lowStockTitle/Body` work with the stored `names` and `onHand/min/unit`.
- Audit: `audit/lib/action-name.ts` (`actionMessageKey`, `actionLabel`); `AuditScreen` and `AuditSheet` show the translated action with the code beneath; `audit.actionNames.*` covers every action string the modules write today (dots become underscores). A new action without a translation shows its code.
- Messages: new namespace `notifications`; `audit.actionNames` added. All four languages.

## Step 11 (Fix 05 part 1 of 3) - settings framework
Files (under `src/modules/settings` unless noted):
- `lib/registry.ts` (pure: `groupDefs`, `GROUP_ORDER`, `GROUP_WRITE_PERMISSION`, `resolveValue/resolveAll`, `validateChanges`, `sameValue`, `dirtyKeys`, `matchesSearch`, `toMeta`, `itemMessageBase`), `lib/schemas.ts` (zod + defaults + keys for Localization and Print), `lib/define.ts` (`defineSetting`, derives message keys `settings.items.<key with dots as _>.{label,description,options.<v>}`).
- `settings.ts` registers Localization (default language, time zone, currency code/symbol), Print (paper, margin, default copies, two copy labels in 4 languages, header/footer text, show logo) and Security (the five existing `auth.*` keys: session length, lockout, password length, attempts). `nav.ts` adds Settings to Administration (`settings.view`).
- Existing module settings are registered by thin root files: `inventory/settings.ts` (4 keys; decimals sits in the Localization tab), `batches/settings.ts` (5 keys), `weighbridge/settings.ts` (9 keys). They reuse the existing zod schemas and defaults. Edited file: `batches/server/settings.ts` (key map, defaults and `BatchSettings` moved to the pure `batches/lib/settings-keys.ts` and re-exported, so the browser can import the registry without server code; behaviour unchanged).
- `server/index.ts`: `getSetting`, `getSettingsBundle`, `SettingsCache` (per-request cache), `setSetting`, `saveSettings` (all-or-nothing, validated against the registry, version bump, one `settings.update` audit row), `resetSettings`, `loadSnapshot`, `SettingsError`. `server/savers.ts`: batch and weighbridge keys are saved through `saveBatchSettings` / `saveWeighbridgeSettings` (they audit themselves). `server/routes.ts`.
- Routes: `GET /api/settings` (`settings.view`; `{ values, versions }`), `PUT /api/settings { values }` and `POST /api/settings/reset { keys }` (`settings.manage`; keys of inventory and weighbridge also need `inventory.settings` / `weighbridge.settings`). Errors: `unknown_key`, `invalid_value` (params.keys), `permission_denied`, `not_station_setting`, translated as `settings.errors.*`.
- Screen `/[locale]/settings` (`settings.view`): `components/SettingsScreen.tsx` (tabs per group, search, reset to default, sticky save bar, unsaved-changes guard), `SettingControl.tsx`, editors `ShiftsEditor.tsx`, `SimpleEditors.tsx` (label size, weighbridge close rules, JSON for custom batch fields).
- Messages: new namespace `settings` and `nav.settings` in 4 languages.
Contracts:
- Read settings server-side with `getSetting`/`getSettingsBundle`; module loaders (`loadSettings`, `loadBatchSettings`, `loadWeighbridgeSettings`, `loadAuthSettings`) still work and read the same rows.
- `app_settings` rows are keyed `(key, scope, scope_id)`; Step 11 only writes scope `global`.

## Step 12 (Fix 05 part 2) - company profile
- `src/modules/company/lib/company.ts`: zod schema, `readCompany`, `toCompanyProfile` (-> print `CompanyProfile`), image decode, audit view. Stored as ONE `app_settings` row, key `company.profile` (global scope); images are base64 inside it (max 400 KB each, PNG/JPEG), so it works on Vercel and syncs like any setting.
- `company/server`: `loadCompany`, `saveCompany` (needs `settings.manage`, version check -> `version_conflict`, audit `company.update`), `getCompanyProfile(locale, tx?, cache?)`, `getPrintOptions(locale, overrides?, tx?)`, `getReportPrintOptions(locale)` (print/localization settings + company, for `renderPdf` / `renderReportPdf`).
- Routes: `GET/PUT /api/company`, `GET/PUT /api/settings/[key]` (registered keys only). Page `/[locale]/settings/company`, nav entry under Administration (`settings.view`).
- Permissions are the existing `settings.view` / `settings.manage` (not `settings.edit`).
- Callers of `renderPdf` that print documents should call `getPrintOptions`; `renderLabelsPdf` is unchanged (labels carry no company header).

## Step 13 (Fix 05 part 3 of 3) - storage drivers and files API
- `src/adapters/storage`: `object.ts` (generic `ObjectTransport` -> `Storage`, `StorageNotFoundError`), `s3.ts` (`createS3Storage`, `createS3Transport`, AWS SDK v3, MinIO path-style, ranges), `vercel-blob.ts` (`createBlobStorage`, `createBlobTransport`; URLs never shown, keys kept exact), `index.ts` (`createStorage(env)`, `getStorage()` choose the driver from `STORAGE_DRIVER` as `parseEnv` resolves it). `types.ts` unchanged.
- `src/modules/files`: `lib/purposes.ts` (`FILE_PURPOSES` with mime/size/permission per purpose, signature check, `checkUpload`, `parseRange`, `etagMatches`), `server/index.ts` (`storeFile`, `deleteFile`, `findFileByKey`), `server/routes.ts`, `components/files-client.ts` (`uploadFile`, `deleteStoredFile`, `fileUrl`).
- Routes: `POST /api/files` (multipart `purpose`, `file`, optional `sha256`; server re-hashes; same bytes + purpose return the existing row), `GET /api/files/<key>` (read permission of the purpose, ETag/304, single Range, nosniff, sandbox CSP), `DELETE /api/files/<key>` (write permission; foreign keys to `files` make it 409 `file_in_use`).
- `scripts/storage-copy.mjs` (`npm run storage:copy -- --from vercel-blob --to local`): any driver to any driver, same keys, skips objects with an equal hash, read-back verification, `FROM_*`/`TO_*` settings.
- Company logo/stamp/signature pickers now use `FileDropzone`. Company images stay embedded in the profile (base64, by design of Step 12: read-only Vercel disk and sync); the files API serves the weighbridge/attendance photos and attachments of later steps.
- Messages: new `storage` (file errors, purposes) and `print` namespaces in 4 languages. New dependencies in package.json: `@aws-sdk/client-s3`, `@vercel/blob` (run `npm install`).

## Step 14 (Fix 06 part 1 of 3) - master data API, CSV, snapshot
Files (under `src/modules/masterdata`):
- `lib/types.ts`, `lib/schemas.ts` (zod; messages are error codes; `itemCreateSchema`, `itemPatchSchema`, `partyCreateSchema`, `partyPatchSchema`, `unitCreateSchema`, `unitPatchSchema`, list queries), `lib/rules.ts` (`normalizeItem`: rebar spec fields only for `finished_product`, scrap grade only for `scrap`, kg/m from diameter (d² x 0.00617), every allowed unit must convert with `convertQuantity`; `orderUnits`; `normalizeParty`), `lib/csv.ts` (`parseCsv`, `matchColumns`, `planItemImport`, `planPartyImport`, `templateCsv`, `itemsToCsv`, `partiesToCsv`), `lib/messages.ts` (column labels and accepted words from `messages/*/masterdata.json`), `lib/snapshot.ts` (`shapeSnapshot`, `snapshotEtag`, `SNAPSHOT_SETTING_KEYS`).
- `server/`: `items.ts`, `categories.ts`, `parties.ts`, `units.ts`, `import.ts` (`importCsv`), `snapshot.ts` (`buildSnapshot`), `routes.ts`, `index.ts`, `errors.ts` (`MasterdataError`), `shared.ts` (`isReferenced` reads foreign keys from the catalog).
- Routes (`/api/masterdata/...`): `items` GET/POST, `items/[id]` GET/PATCH, `items/[id]/active` PUT; same for `categories` and `parties`; `units` GET/POST, `units/[code]` PATCH; `import` POST `{ kind, csv, commit?, onExisting? }` (preview writes nothing; commit is all-or-nothing, one audit row `masterdata.import`); `export` GET `?kind&locale`; `template` GET `?kind&locale`; `snapshot` GET.
- Permissions: reads `masterdata.view`, writes `masterdata.manage`; exporting parties needs `masterdata.manage` (contact data). The existing `masterdata.*` role grants in `auth/permissions.ts` already cover all ten roles per the role table, so nothing changed there.
- Migration `0301_masterdata_fix.sql` (indexes, base unit always in `allowed_units`, built-in unit names completed in 4 languages).
- Messages: new namespace `masterdata` (csv column labels, item/party type words, yes/no, 31 error codes) in 4 languages.
Contracts:
- `GET /api/masterdata/snapshot` -> `data: { items, parties, units, categories, settings }` (`categories` is an addition to the Chapter 3 contract), strong `ETag` `"md-<32 hex>"`, `If-None-Match` -> 304, `Cache-Control: private, no-cache`. Items drop notes and timestamps; parties carry contact data only for `masterdata.manage`, otherwise `{ id, code, type, names, isActive }`; settings are limited to `SNAPSHOT_SETTING_KEYS`.
- Items and parties are never deleted, only switched off (`PUT .../active`). An item with stock cannot be deactivated (`item_has_stock`); type and base unit of an item that anything references cannot change (`item_in_use`). Built-in units keep their factor (`system_unit_locked`); their names can be edited.
- CSV: UTF-8 (BOM written), delimiter `,` `;` or tab, header = key or label in any of the four languages, blank cell on an existing code keeps the stored value, allowed units / phones separated by `|`, tax ids `LABEL:value|LABEL:value`, limits 1 MB and 2000 rows. Exports are re-importable (booleans `true/false`, type codes).
- Item/party codes are stored upper-case; legacy codes keep their stored letter case on update.

## Step 15 (Fix 06 part 2 of 3) - master data screens
Files (under `src/modules/masterdata` unless noted):
- `lib/screen-logic.ts` (pure: `emptyItemForm`, `itemToForm`, `itemPayload`, `itemPatch` (only changed fields, code never patched), `specFieldsFor`, `unitsOfDimension`, party equivalents `partyPayload`/`partyPatch`/`splitPhones`, tab filters, import wizard rules `canCommit`/`problemRows`/`previewCapped`/`readCsvFile`).
- `components/`: `md-client.ts` (fetchers over `/api/masterdata/*`, `mdKeys`), `use-md.ts` (`useMdError` tries `masterdata.errors.<code>` then `errors.<code>`; `fieldErrorKey`), `MasterdataTabs.tsx`, `ItemsScreen.tsx` + `ItemFormDialog.tsx`, `PartiesScreen.tsx` + `PartyFormDialog.tsx`, `CategoriesScreen.tsx`, `UnitsScreen.tsx`, `ImportScreen.tsx` (upload -> preview -> fix -> commit).
- Pages `/[locale]/masterdata/{items,categories,parties,units}` need `masterdata.view`; `/masterdata/import` needs `masterdata.manage`; `/masterdata` redirects to items. Server pages use `pageAccess`; buttons use `useCan('masterdata.manage')`; the API re-checks.
- `nav.ts` (Administration: Items, Suppliers and customers, Units; all `masterdata.view`), `search.ts` (items and parties, active only, min 2 characters, no contact data).
- Migration `0302_masterdata_categories_seed.sql`: seven example categories in 4 languages, inserted only if no category with that English name exists.
- Messages: new namespaces `items`, `parties`, `units`; `masterdata` extended (`nav`, `search`, `common`, `categories`, `import`); `nav.masterdataItems/Parties/Units`. All four languages.
Contracts:
- Item edit sends a PATCH with only the changed fields; type/base unit are sent only when changed, so `item_in_use` appears only when the person really changed them.
- Parties list shows contact columns only with `masterdata.manage` (the API already strips them otherwise).
- The import permission of the brief is `masterdata.manage` (there is no separate `masterdata.import` key).
- Not in this step: the setup assistant (a later part of Fix 06).


## Step 16 (Fix 06 part 3 of 3) - setup assistant and number formats
Files:
- `src/modules/numbering/lib/formats.ts` (pure: `NUMBER_FORMAT_KEYS` (the ten editable keys), `numberFormatInput`, `checkFormat` -> error code or null, `previewFormat`, `normalizeFormat`, `sameFormat`), `server/formats.ts` (`listFormats(tx, now)` with the next number from `previewNumber`, `updateFormat(tx, key, input, ctx)`: `settings.manage`, advisory lock, audit `numbering.update`, `NumberingError`), `server/routes.ts`, `components/NumberingScreen.tsx` (+ `numbering-client.ts`), `nav.ts`.
- `src/modules/setup/lib/steps.ts` (pure: `computeSetup(facts)`, `SETUP_STEP_IDS`, `STEP_HREF`, `CONFIRMABLE`, `showsSetupBanner`), `server/index.ts` (`loadFacts`, `loadSetupStatus`, `confirmStep`; one confirmation row `app_settings.setup.confirmed`, audit `setup.confirm`), `server/routes.ts`, `components/SetupAssistant.tsx`, `SetupBanner.tsx`, `nav.ts`.
- Routes: `GET /api/numbering` (`settings.view`; `{ formats, timeZone }`), `PUT /api/numbering/<key>` (`settings.manage`), `GET /api/setup` (`settings.view`), `POST /api/setup/confirm { step }` (`settings.manage`).
- Pages: `/[locale]/setup-assistant` and `/[locale]/settings/numbering`, both `settings.view`; nav entries under Administration (labels `setup.nav.title`, `numbering.nav.title`).
- Edited: `app/[locale]/(app)/dashboard/page.tsx` (setup banner for admin and manager until complete; a failed lookup never blocks the dashboard), `settings/components/SettingsScreen.tsx` (opens the tab named in `?group=`), `messages/*/audit.json` (`numbering_update`, `setup_confirm`).
- Messages: new namespaces `setup` and `numbering` in 4 languages.
Contracts:
- Steps tick from data: company = legal name saved; items = an active raw material and an active finished product; parties = one active party; units = an own unit; numbering = at least one `numbering.update` audit row; localization/print = a saved setting. Units, numbering, localization and print start with seeded defaults, so an admin may also confirm them (`by: 'confirmed'`). Data always wins over a confirmation.
- A format must contain exactly one `{SEQ:n}` and a date part matching its reset policy (so numbers never repeat); result at most 32 characters; prefix upper-case letters, digits, hyphen. Numbers already issued keep their text.

## Step 17 (Fix 07 part 1): offline UI
- `@/modules/offline/client` now also exports `SaveStateBadge`, `SaveStateLabel`, `SyncStatusChip` (supersedes "NOT yet exported" in Chapter 4).
- `SaveStateBadge({ recordId, savedAt })`: Saved on device / on plant server / synced to head office / needs attention, over `useSaveState`.
- `SyncStatusChip`: header widget (`src/modules/offline/header.ts`, order 5): connection, unsent count, popover with head-office state, "Check connection", link to the outbox.
- Page `/sync/outbox` (`OutboxView`): one list of records and files (problems first), details, retry, retry all, edit-and-resend (JSON body), discard with confirm, export of failed items, storage usage, clear cache (unsent work kept), sign-in banner when sending is paused or an item needs a session. Open to every signed-in user; items of other users are shown but not actionable.
- `OutboxSync` (`components/outbox-sync.tsx`) calls `useOutboxSync()`; `AppShell` mounts it (inside the app's QueryClientProvider). `outbox.setUser` was already called by `AuthProvider`, `LoginForm` and `useSignOut` (verified).
- Pure logic with tests: `lib/status-view.ts` (`chipLevel`, `buildRows`, `canRetry/canEdit/canDiscard`, `errorKey`, `needsSignIn`, `parseBody`, `exportFileName`).
- Messages: `offline.chip.*`, `sync.{cacheCleared,storageUnknown,details,edit,actions.showDetails,hideDetails}`, new namespace `pwa` (install, update, offlinePage) in 4 languages; used by later steps (install prompt, update toast, offline page).
- `vitest.config.ts`: `server.deps.inline: ['next-intl']` so tests that load `@/i18n/navigation` resolve.

## Step 18 (Fix 07 part 2): PWA
- `src/app/sw.ts` (Serwist worker) -> `public/sw.js`; rules in `modules/offline/lib/sw-rules.ts` (`classifyRequest`, `isSensitivePage`, `SWR_API_ALLOW_LIST`, `localeOfPath`, `offlinePath`).
- `GET /manifest.webmanifest` (`src/app/manifest.webmanifest/route.ts`, `modules/offline/lib/manifest.ts` `buildManifest`); icons `public/icons/` made by `scripts/make-icons.mjs` (`npm run icons`).
- Page `/{locale}/offline` (public, static); components `PwaClient`, `InstallPrompt`, `UpdateToast`, `OfflineActions` in `modules/offline/components/`; pure `lib/pwa-logic.ts` (`installMode`, `isIosSafari`, `snoozed`).
- `ItemFormDialog` creates through `useOfflineMutation` (POST `/api/masterdata/items`, orderKey `masterdata:items`); new optional prop `onQueued`.
- Config: `next.config.ts` wraps `withSerwist`; deps `serwist`, `@serwist/next` 9.0.14 (run `npm install`). Details: `docs/PWA.md`.

## Step 19 - print dialog
- `src/modules/print/client/index.ts`: `PrintDialog`, `PrintButton`, `buildPdfUrl`. Props: `documentUrl` (PDF endpoint taking `?locale&copies&paper&disposition`), `entityType`, `entityId`, `title`, `userId`.
- `src/modules/print/lib/schemas.ts`: `printAuditBody`, `printQuerySchema`; `lib/dialog-logic.ts`: stored choice, URL building.
- `src/modules/print/server/{audit,defaults}.ts`; routes `src/app/api/print/{audit,defaults}/route.ts` (permission `print.use`).
- `print/permissions.ts` adds `system.diagnostics` and grants for all roles; `print/settings.ts` adds `print.document_locale`.

## Step 20 (Fix 08 part 2) - report viewer, PDF self-test
- Migration `0501_report_presets.sql` (`report_presets`: private per user, report and name).
- `src/modules/reports/lib/{filter-fields,query,sort}.ts` (pure: filter bar fields from a report's zod schema via `z.toJSONSchema`, query/preset helpers, decimal-safe sorting); `server/{run,context}.ts` (`findReport`, `requireReport`, `runReportView` reads at most 5000 rows, `reportContext`, `describeFilters`); `components/{report-viewer,reports-index,report-client}`.
- Routes: `GET /api/reports` (reports the user may open), `GET /api/reports/<id>` (filters, page, sort, totals), `GET /api/reports/<id>/export?format=xlsx|csv|pdf[&locale&copies&paper&disposition]` (one `report.export` audit row each; PDF stops at 500 rows and says so), `GET|POST|DELETE /api/reports/<id>/presets`. Each enforces the report's own permission.
- Pages: `/reports`, `/reports/<id>` (report permission), `/system/pdf-selftest` (`system.diagnostics`, API `GET /api/system/pdf-selftest?locale&copies&rows&paper&disposition`).
- Nav: `reports/nav.ts` (needs `reports.view`), `print/nav.ts` (self-test). `print/permissions.ts` now grants `reports.view` to every operational role. Messages: `reports.{viewer,index,filters,values,groups}`, `print.selftest`, `nav.{reports,pdfSelftest}` in 4 languages.
- Inventory (5) and batches (5) reports were already exported as `reports` and collected in `reports.gen.ts`; no change needed.

## Chapter 6 (Fix 09, step 21): inventory API
- `@/modules/inventory/server/routes`: `stockRoute`, `itemLedgerRoute`, `movementsListRoute`, `movementGetRoute`, `lotsListRoute`, `receiveRoute`, `dispatchRoute` (guard, post, `afterDispatch` in one transaction), `adjustRoute`, `reverseRoute`, `countsListRoute`, `countCreateRoute`, `countGetRoute` (hides expected quantities in blind counts), `countStartRoute|RecordRoute|SubmitRoute|ReopenRoute|ApproveRoute|CancelRoute`, `alertRulesListRoute`, `alertRuleSaveRoute`, `alertRuleDeleteRoute`, `reasonsListRoute`, `reasonCreateRoute`, `reasonUpdateRoute`.
- `@/modules/inventory/server/queries`: `stockOverview`, `itemLedger` (running balance), `listMovements`, `getMovement`, `listLotsPage`, `listCountSessions`, `countLineItems`, `listAlertRules`, `saveAlertRule`, `deleteAlertRule`, `listReasonCodes`, `createReasonCode`, `updateReasonCode`, `assertAttachments`.
- `@/modules/inventory/lib/api-schemas`: query schemas and `receiveSchema`, `dispatchSchema`, `adjustSchema` (reason code and note required).
- Routes under `src/app/api/inventory/**` (21 files, thin re-exports). File purpose `inventory-attachment` (write `inventory.receive`, read `inventory.view`) added in `files/lib/purposes.ts`.

## Chapter 6 (Fix 09, step 22): inventory screens
- Pages under `src/app/[locale]/(app)/inventory/`: `/inventory` (redirects to stock), `stock`, `stock/[itemId]` (ledger), `receive`, `dispatch`, `adjust`, `counts`, `counts/[id]`, `alerts`, `movements/[id]`. Each page runs `pageAccess` (403 panel without the permission): `inventory.view` for stock, ledger, counts, alerts and movement detail; `inventory.receive`, `inventory.dispatch`, `inventory.adjust` for the three booking forms. Buttons inside the screens use `useCan` (reverse, count, count approve, alert rules, override).
- Screens in `src/modules/inventory/components/`: `StockScreen`, `LedgerScreen`, `ReceiveScreen`, `DispatchScreen`, `AdjustScreen`, `CountsScreen`, `CountDetailScreen`, `AlertsScreen`, `MovementDetailScreen`; shared `MovementShared` (`QuantityUnitField`, `PostedPanel`), `pickers` (`ItemPicker`, `PartyPicker`), `inv-client` (fetchers and query keys), `use-inv` (`useInvError`, `fieldErrorKey`, `useInvName`). Bookings and count creation go through `useOfflineMutation` with a "Pending number" state.
- Pure logic with tests: `lib/screen-logic.ts` (`showQuantity`, `quantityError`, `dispatchErrors`, `pickBatch`, `lineVariance`, ...), `lib/screen-logic.test.ts`, `lib/screens-i18n.test.ts` (same keys and placeholders in 4 languages).
- Registries: `inventory/nav.ts` (6 entries), `inventory/search.ts` (stock search to the ledger), `inventory/dashboard.tsx` + `components/StockAlertsWidget.tsx` (low and out-of-stock card, permission `inventory.view`).
- Messages: new namespace `inv` (stock, ledger, receive, dispatch, adjust, counts, count, alerts, movement, posted, picker, source, fieldErrors, dashboard, search) and `nav.inventory*` in 4 languages.
- Edited: `server/queries.ts` (movement attachments carry `key`), `permissions.ts` (no `admin` key, manager gets every inventory permission, as the auth tests require), `routes.test.ts` (nine non-admin roles), `lib/screen-logic.ts` (tonne view shows 6 decimals, 0.1 kg is 0.0001 t, not 0).

## Chapter 6 (Fix 09, step 23): inventory dashboard and search
- `inventory/dashboard.tsx`: second card `inventory-by-type` (`components/StockByTypeWidget.tsx`, pure `lib/overview.ts` `typeSummary`, tested in `lib/overview.test.ts`); permission `inventory.view`.
- `inventory/search.ts`: providers `inventory-stock`, `inventory-lots` (opens item ledger), `inventory-movements` (opens `/inventory/movements/<id>`).
- Messages: `inv.dashboard.{typeTitle,noItems,itemCount,okShort}`, `inv.search.{lots,movements}` in 4 languages. Nav, settings, notification link `/inventory/stock?item=<id>` and role grants were already complete from steps 21-22.

## Chapter 7 / Fix 10 part 1 (step 24): batches API
Handlers in `src/modules/batches/server/routes.ts` (all through `apiRoute`; thin files under `src/app/api/batches/**`), zod in `batches/lib/api-schemas.ts`.
Routes: `GET/POST /api/batches`; `GET/PATCH /api/batches/[id]` (detail returns batch, events, consumptions, outputs, bundles, `allowedStatuses`, `canOverride`); `POST [id]/status` (override moves need `batches.status_override` + reason); `POST [id]/issue`; `POST consumptions/[id]/reverse`; `POST [id]/output`; `POST outputs/[id]/reverse`; `GET [id]/labels?format=pdf|zpl&batch=1&bundles=all|ids` (`renderLabelsPdf` + `pdfResponse`; ZPL is an English text download); `POST [id]/labels/printed`; `GET [id]/trace`, `GET trace/lot?lotId|lotNo`, `GET trace/weighbridge/[id]` (`batches.trace`); `GET scan?code=` (`parseLabelCode` + `getBatchByNumber`, falls back to bundle number; error `code_not_found`); `GET/PUT settings` (PUT needs `settings.manage`).
Batch numbers come only from `createBatch` -> `allocateContextNumber`. `clientMutationId` = `X-Client-Mutation-Id`.
`batches/permissions.ts` grants all nine non-admin roles explicitly (production/supervisor: view, create, issue, output, labels, trace; store_keeper: view, issue; quality_technician: view, trace; qc_manager: view, trace, status_override; weighbridge_operator and hr: none; auditor: view, trace; manager: all).

## Chapter 7 / Fix 10 part 2 (step 25): batch screens
Pages under `src/app/[locale]/(app)/batches/`: `/batches` (register, `batches.view`), `/batches/[id]` (detail), `/batches/[id]/issue` (`batches.issue`), `/batches/[id]/output` (`batches.output`), `/batches/trace` (`batches.trace`; `?batch=<id>`, `?lot=<lotNo>`, `?wb=<weighbridge id>`). Each page re-checks the permission with `pageAccess` and renders `ForbiddenPanel` otherwise.
Components `batches/components/`: `BatchRegisterScreen`, `NewBatchDialog`, `BatchDetailScreen`, `BatchDialogs` (`StatusDialog`, `ReverseDialog`, `LabelsDialog` = PrintDialog for PDF 1-2 copies, ZPL download with `labels.zplNote`, then an explicit "mark as printed" call), `IssueScreen` (FIFO suggestion with live lot availability; manual picks only when `allowManualLots`), `OutputScreen` (bundle generator / manual list with the engine's `planBundles` as live preview), `TraceScreen` + `TraceViews` (expandable tree, SVG flow, CSV export, print), `batches-client.ts` (fetchers, `Wire<T>` types). Writes go through `useOfflineMutation` (create, issue, output); status, reversals and label marks are online calls.
Pure logic + tests: `batches/lib/screen-logic.ts` (`fifoPlan`, `issueErrors`, `bundlePreview`, `outputErrors`, `flowLayout`, `EXISTING_ROUTES`). `batches/nav.ts`, `batches/search.ts` (new). Messages: new namespace `bat` and `nav.batches*` in 4 languages.
Weighbridge links in the trace stay hidden until `'/weighbridge/reports/[id]'` is added to `EXISTING_ROUTES`. Not built: dashboard card registration for batches.

## Chapter 7 / Fix 10 part 3 (step 26): batch dashboard, settings editor, checks
- `batches/dashboard.tsx` registers two cards (permission `batches.view`): `batches-today-output` (`getTodayOutput`, tonnes, batches, bundles, pieces) and `batches-held` (`getHeldBatches`, newest first, link to each batch). Components `batches/components/BatchWidgets.tsx` (`TodayOutputWidget`, `HeldBatchesWidget`, server-rendered). Titles `batches.dashboard.*`, texts `bat.dashboard.*` in 4 languages.
- `settings/components/CustomFieldsEditor.tsx`: editor for `batches.custom_fields` (per finished product: code, type text/number/date, name in four languages, required); wired in `SettingControl.tsx`. Messages `settings.editors.customFields.*` in 4 languages. Shifts and label size already had editors (`ShiftsEditor`, `LabelSizeEditor`); the five batch settings are registered in `batches/settings.ts`.
- Verified in code: inventory dispatch (`inventory/server/routes.ts`) and weighbridge close call `assertDispatchable` before and `afterDispatch` after posting, in one transaction; `batchReleaseGuard` refuses unreleased batches with `batches.errors.batch_not_released`.
- Tests: `batches/lib/part3.test.ts` (4 namespaces x 4 languages same keys and placeholders, setting labels, role grants for all nine roles, registries).

## Chapter 8 / Fix 11 part 1 (step 27): quality server
`src/modules/quality/server/{common,settings,parameters,templates,inspections,review,index}.ts`, `lib/{template,schema,types,example-template}.ts`, `permissions.ts` (all ten roles), `settings.ts` (`quality.separation_of_duties`), messages `messages/<locale>/quality.json` (errors, notify, settings, labels). Services are `fn(tx, input, { actor, now? })`; errors are `QualityError` (`quality.errors.<code>`). Routes, signing and screens are later parts.

## Chapter 8, Fix 11 part 2 (step 28): quality certificates, signing, API
- `quality/lib/signing.ts` (Ed25519 sign/verify, AES-256-GCM key wrap, `CERT_SIGNING_PRIVATE_KEY` parsing, 128-bit tokens), `quality/lib/certificate.ts` (content types, `hashContent`, `checkAuthenticity`, status machine, zod schemas), `quality/lib/api-schemas.ts`.
- `quality/server/keys.ts` (`loadSigner`: key pair created on first use into `signing_keys`, or taken from the environment), `server/certificates.ts` (`issueCertificate`, `supersedeCertificate`, `revokeCertificate`, `verifyCertificateToken`, `checkCertificate`, `listCertificates`, `getCertificate`), `server/certificate-pdf.tsx` (`renderCertificatePdf`), `server/routes.ts` (all handlers).
- Routes `src/app/api/quality/{parameters,templates,inspections,certificates,settings}/**` and public `GET /api/verify/[token]` (30 requests per minute per address, DB counter).
- Migration `0801_certificate_customer_optional.sql` (customer optional, index by inspection).
- Chain: `prev_certificate_hash` = content hash of the newest certificate (zeros for the first); the signature covers number, version, content hash and chain link. Advisory locks 727276 (chain) and 727277 (key).

## Chapter 8, Fix 12 part 1 (step 29): quality screens
- Pages `src/app/[locale]/(app)/quality/{page,templates,inspections,inspections/[id],approvals,approvals/[id],held,certificates}` (each re-checks its permission on the server); `/quality` redirects to inspections.
- Components `src/modules/quality/components/*` (templates + parameter library, template builder with live formula check, example loader with warning, inspection grid with live pass/fail, approvals/review with separation-of-duties message and hold decision, held board with ageing, certificate register with issue / supersede / revoke dialogs); `qc-client.ts`, `use-qc.ts` (`useOfflineMutation` for entry forms).
- `quality/lib/screen-logic.ts` (pure helpers, tested in `screen-logic.test.ts`), `quality/server/{held,held-route}.ts` + `GET /api/quality/held`, `quality/nav.ts`.
- Messages: new namespace `qc` (4 languages, 288 identical keys), `nav.quality*` labels.
- Not in this step: certificate PDF layout polish and the public verification page (later parts of Fix 12).

## Quality certificates (step 30)
`quality/lib/certificate-view.ts` (verify URL, short hash, conform rule), `quality/server/certificate-document.ts` (stored PDF), public page `app/[locale]/verify/[token]`.

## Step 31
`src/modules/quality/{search,dashboard,reports}.ts`, `src/modules/quality/lib/fingerprint.ts`, `src/app/.well-known/certificate-key/route.ts`.

## Step 32: cameras, part 1
- `modules/cameras/server/routes.ts` (stations, slot assignments, heartbeat, event log; `/api/stations/**`, `/api/cameras/**`), `client/manager.ts` (`createCameraManager`), `lib/schemas.ts`, `cameras` messages in 4 languages. No pages or dialog yet.

## Step 33: cameras, browser side
`modules/cameras/client/{manager,capture,station,use-camera-manager}.ts` (`useCameraManager(stationId)`: `slots`, `newCamera`, `captureAll()`, `reconnect()`, `reload()`), `components/WorkstationGate.tsx` (first-run workstation name; takes `canConfigure`), `client/manager.test.ts`. Not yet mounted on a page.

## Step 34 (partial): camera UI
`/cameras`, `CameraHeader` (single camera manager, health, new-camera dialog), `modules/cameras/{permissions,nav,header}.ts`, `client/store.ts`.

## Step 35 (partial): device gateway
`services/device-gateway` (own package): pairing token, CORS/private-network, add camera by address, encrypted logins, MJPEG + snapshot, SSE, health. Not done: auto discovery (ONVIF, SSDP, mDNS, subnet), ERP pairing screen and its translations.

## Device gateway modules
`services/device-gateway/src/modules/{camera,discovery,simulator}`, each exports `register(app)`.

## Device gateway, ERP side
`createGatewayClient(url, token)` in `src/adapters/gateway`; `stillUrl()` maps preview to snapshot URL. No UI yet.

## Step 38 (partial): OCR server core
modules/ocr: permissions, server/service + routes; POST /api/evidence, GET /api/evidence/[id]/image, POST /api/ocr/readings, /api/ocr/confirm.

## Step 39 (part 2)
Added `src/adapters/ocr` (browser and worker drivers, persist), `/api/ocr/worker`, `scripts/copy-ocr.mjs`. Verify UI and OCR lab not built.

## Step 40 (partial)
Added `@/modules/ocr/client` (uploadEvidence, readCapture, OcrVerifyCard) and `ocr.verify.*` in 4 languages. tsc and tests NOT run. Open: OcrVerifyList, detected box, OCR Lab, nav.ts, settings.ts, evidence namespace.

## Step 41: OCR worker (Chapter 10, part 2)
`services/ocr-worker` (Python 3.11, FastAPI, own package): `app/{main,security,config,images,engines,plate,weight,text,fetch_models}.py`, `tests/`, `Dockerfile`, `README.md`. `GET /health`; `POST /v1/read`, alias `/read` (used by `src/adapters/ocr/worker.ts`). PaddleOCR 2.10 with local models, Tesseract fallback, OpenCV seven-segment decoder. Returns `RawRead` plus `characters` and `bbox`. No app code or messages changed (`ocr.errors.worker_unavailable` already covers failures).

## Step 42: OCR worker wiring
`src/adapters/ocr/worker.ts` (`callWorkerRead`, `checkWorker`, `WorkerError`); `modules/ocr/server/worker-proxy.ts`; `POST /api/ocr/read` (`/api/ocr/worker` is an alias), `GET /api/ocr/health` (`ocr.diagnostics`), `GET /api/ocr/config`; OCR Lab at `/system/ocr-lab` (`ocr.nav`); `readCapture()` now follows `OCR_DRIVER`. Worker `/health` returns `auth`. Docs `OCR_WORKER.md`, compose `services/ocr-worker/compose.yml`.

## Step 43: weighbridge API
`src/modules/weighbridge/server/routes.ts` holds every handler; `src/app/api/weighbridge/**` re-exports them (POST saves vehicles/drivers, PUT saves settings). New keys `weighbridge.reports`, `weighbridge.reprint`. No screens yet.

## Weighbridge screens
/weighbridge/{on-site,transactions}: components/VisitList.tsx.

## Step 45 (partial)
- weighbridge/lib/console.ts: buildPass() + tests, console_* errors in 4 languages. Gate console screen not built yet.

## Step 46 (partial): Review and close
`/weighbridge/transactions/[id]/review` (ReviewClose): weights and formula, flag override, batch allocations, close. Linked from the on-site list. Not built: arrival/departure capture console.

## Step 47 (partial)
- PassCapture + /weighbridge/gate/[id]?pass=arrival|departure. Manual weight only. No start form, scale/plate OCR, nav entry.
RESUME: weighbridge/components/GateConsole.tsx (start form, deriveStep, OCR, nav).

## Step 48 (partial: Chapter 12 PDFs)
- weighbridge/pdf (model, document, route): GET /api/weighbridge/transactions/[id]/report. PDF render and 1/2-copy page counts not tested.

## Weighbridge report storage (Step 49)
- pdf/generate.tsx: generateReport(); server/report-hook.ts: storeReport(), used by hooks.ts and passes.ts.

## Weighbridge reports, archive, integrity (Step 50)
Pages `/weighbridge/transactions/[id]` (visit + print), `/weighbridge/history`, `/weighbridge/integrity`. API `GET /api/weighbridge/{history,documents/[id],integrity,integrity/pdf}`; `transactions/[id]/report` now takes `locale, copies, paper, disposition, kind`.
Reprint rule (`lib/print.ts`): any recorded `print.document` audit row makes the next render watermarked and requires `weighbridge.reprint`. Only the clean single copy is archived. `reports.ts`: `weighbridge.register`. Source links for visits point to the visit page.

## Step 51: attendance server (Chapter 13 part 1)
- `modules/attendance/server` (import from `./server`): employees (+ departments/designations), calendar (shifts, assignments, holidays, reason codes), punches (manual, correction, bulk decide, unmatched), sheets (create, lines, submit, decide), days (`recomputeDays`, `recomputeRange`, `getVerifiedAttendance`, `listUnverifiedDays`), import (`previewImport`, `commitImport`; CSV/XLSX).
- All services are `fn(tx, input, ctx)` and check `ctx.actor.can`; errors are `AttendanceError` -> `attendance.errors.<code>`.
- `lib/{windows,schema,rules,import}`; `engine` adds `lateMinutes`, `earlyMinutes`, `rules.deductBreak`. Migration 1301.
- Permissions moved from `auth/permissions.ts` to `attendance/permissions.ts`; `hr.view/manage` renamed to `hr.employees.view/manage`.
- Not yet: API routes, screens, nav (later parts).

## Step 52: attendance API (Chapter 13 part 1)
- Routes `/api/employees/**` and `/api/attendance/**`; handlers in `modules/attendance/server/routes.ts`, query shapes in `lib/api-schemas.ts`, extra reads in `server/lookups.ts`.
- `GET /api/attendance/lookup` gives names and codes for people without `hr.employees.view`.
- `POST /api/attendance/import/preview` and `/import`: multipart `file`, optional `pinMap` (JSON).
- `POST /api/attendance/days/recompute`: at most 62 days per call.
- `manager` also gets `attendance.enter`, `attendance.sheets`, `attendance.import`.
- Not yet: screens, nav (next part).

## Step 54: ADMS fingerprint gateway (Chapter 13 part 2)
- `services/device-gateway/src/modules/attendance-adms/`: `parser` (ATTLOG, handshake), `queue` (fsynced JSONL), `devices` (encrypted tokens), `forwarder` (HMAC, retry), `server` (/iclock listener on `ADMS_PORT`), `index` (plug-in + `/api/adms` management). `scripts/adms-sim.mjs`.
- Ingest contract: gateway README. `POST /api/attendance/ingest` does NOT exist in the ERP yet; punches wait in the queue.
- Error codes `attendance.errors.{not_paired,invalid_device,device_not_found}` added for the device screens (not built).

## Step 55: terminal ingest and device screen (Chapter 13 part 2)
- `POST /api/attendance/ingest` (no cookie; device token + HMAC, 5 min clock window), `GET|POST /api/attendance/devices`, `PATCH /api/attendance/devices/[id]`, `POST /api/attendance/devices/[id]/token` (`attendance.devices`).
- `attendance/server/{devices,device-routes}.ts`, `lib/{ingest,devices}.ts`, page `/attendance/devices`, namespace `devices`.
- Settings `attendance.{gateway_host,adms_port,device_status_keys}`; status keys off means punch direction `auto`. No migration.
- Register and rotate are not idempotency-stored, so a plain token is never saved; only its hash is.

## Step 56 (partial): payroll foundations
Added payroll permissions, formula component, bank-details encryption, migration 1401, error messages (4 languages). Server services and API are not written yet. tsc, vitest and the PostgreSQL migration have NOT been run.

## Step 57 (partial): payroll advances
- `GET|POST /api/payroll/advances` (`payroll.advances`), `payroll/server/advances.ts`, `payroll/lib/advance.ts`. Permissions `payroll.{rules,lock,adjust}` added.
- Not built: profiles, rules, runs (calculate/review/approve/lock), adjustments, payslips, export. tsc, vitest and PostgreSQL migrations 1400/1401 NOT run.

## Step 58 (partial): payroll periods and runs
`server/runs.ts`; `GET|POST /api/payroll/{periods,runs}`, `POST /api/payroll/runs/{approve,lock}`. Leave, holiday and weekly-off days count as payable. Weekend/holiday minutes are refused. No screens, rules/profiles API, adjustments, payslips or exports yet.

## Step 59 (Ch 15, part 1) - sync data path
Added `1501_sync_attach_late.sql` (report_presets), `POST /api/sync/push`, `GET /api/sync/pull?since=` (headers in the pull route), `sync/server/endpoint.ts`; head office now records site conflicts. Endpoints need APP_ROLE=cloud + SYNC_SITE_TOKEN. Not yet built: worker, admin screen, /api/sync/status.

## Step 60 - sync worker (Ch 15, part 2)
`sync/worker.ts` (`startSyncWorker`, `runCycle`, `pushOnce`, `pullOnce`, `backfill`, `setPaused`), `npm run sync:worker`, `src/instrumentation.ts` (server builds, APP_ROLE=site). `apply.ts` now skips generated columns.
Open: file bytes (`sync_blob_queue`) are not transferred. Seed rows have the same keys on every installation since `1703_sync_stable_seed_ids.sql` (an installation that already recorded stock movements must still be copied to the other side). After turning on payroll sync, delete sync_state peer='backfill'.

Step 60 tests: `src/modules/sync/worker.test.ts` needs SYNC_TEST_SITE_URL and SYNC_TEST_HQ_URL (empty throwaway databases), otherwise the database cases are skipped.

## Step 61 (partial)
Truthful `/api/sync/status`, new `/api/sync/records` and `/api/sync/admin`, `/sync` screen, nav, `sync_admin` (4 languages). `tsc`, 12 tests and i18n:check passed. Not run against PostgreSQL or two instances. Still open: blob sync, sync now, conflict resolution, settings, dashboard tile, public certificate check.

## Step 62 (part 1 of 4): Vercel target
`RUN_MIGRATIONS_ON_BUILD` in `scripts/vercel-prepare.mjs` (logic in `scripts/lib/vercel-build-core.mjs`), noindex header, `docs/DEPLOY_VERCEL.md`. `AUTO_MIGRATE` is declared but not implemented.

## Step 63 (server deployment kit)
Added Dockerfile, docker-compose.yml, deploy/{nginx,systemd,windows}, .env.server.example, scripts/prepare-standalone.mjs, Linux and Windows guides.

## Step 64: backups, maintenance mode, Vercel to server
- `scripts/lib/backup-ops.mjs` (+`.d.mts`): create/verify/retention/off-site/lock, used by `scripts/backup.mjs` and `src/modules/backup/server`.
- `/system/backups` (`system.backup`); `GET|POST /api/system/backups`, `POST .../[name]/verify`, `GET .../[name]/download`, `POST /api/system/maintenance` (`system.maintenance`). Settings `backup.*`.
- Maintenance mode: `app_settings` key `system.maintenance`; `apiRoute` answers 503 `maintenance_mode` to writes except `/api/auth/*` and the switch.
- `scripts/migrate-from-vercel.mjs` (`npm run migrate:from-vercel`), rules in `scripts/lib/migrate-vercel-core.mjs`. No migration.

## Step 65 (part 4 of 4: system health, partial)
Added `modules/system`, page `/system` (`system.view`), migration check in `/api/health?deep=1` (503 when pending).
Not built: app_logs table and recent errors, log retention setting, rate limits, graceful shutdown, diagnostics bundle, OCR/gateway/camera/sync checks, OCR lab link, deploy_checks namespace.

## Step 66 (partial): dashboard layouts
Migration 1701, role default order, per-user show/hide/reorder (`/api/dashboard/layout`), certificate and attendance widgets.

## Step 67 part 2: reports hub
`/reports`: search, per-user favourites (migration 1702 `report_favourites`), grouped permission-filtered reports, last 8 exports with "download again". `GET|PUT /api/reports/hub`; logic in `src/modules/reports/lib/hub.ts`.

## Step 68 (partial): command palette
`modules/search` (header icon, Ctrl/Cmd+K), `GET /api/search`, `search` namespace in 4 languages; `ThemeToggle` listens for `theme-change`.

## Help
`src/modules/help` (topics, nav) and `src/app/[locale]/(app)/help/page.tsx`.

## Step 70
`StartVisit` (`src/modules/weighbridge/components/StartVisit.tsx`) posts to `/api/weighbridge/transactions`, then opens `/weighbridge/gate/[id]`.

## Step 71
`src/db/schema.db.test.ts` checks the Drizzle schema, the table and column names in raw SQL, and the TRUNCATE guards against a migrated database. Migration `1704_integrity_truncate_guards.sql`.

## Step 72
Added `scripts/audit-roles.mjs` (static role matrix) and `modules/sync/components/SyncScreen.tsx`.

## Step 73: runtime gate
`.github/workflows/runtime-audit.yml` (manual or pull request): migrate, seed, checks, all tests, demo data, build, start, smoke, `scripts/journeys.mjs` (rules in `scripts/lib/journey-rules.mjs`), backup/restore drill.

## Step 74
No new files or routes. Edited: src/modules/batches/components/IssueScreen.tsx.

## B14 preferences and help
`modules/notifications`: `lib/{types,preference-schema,desktop}`, `server/preferences`, `settings.ts`, `components/{PreferencesScreen,use-desktop-notifications}`. `modules/help`: `header.ts`, `lib/{topics,shortcuts,tour}`, `components/{HelpWidget,HelpList,HelpActions,ShortcutsDialog,TourDialog}`.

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

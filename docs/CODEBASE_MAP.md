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

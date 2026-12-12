# Codebase map
## Chapter 1 (in progress)
- `@/lib/ids`: newId
- `@/lib/decimal`: dec, add, sub, mul, div, cmp, toDb, DecimalInput
- `@/lib/hash`: sha256Hex, canonicalJson
- `@/lib/format`: formatNumber, formatQuantity, formatCurrency, formatDate, formatDateTime, formatRelative, formatDuration
- `@/config/env`: parseEnv, serverEnv, clientEnv
Decisions: Gregorian calendar and Latin digits in all locales; locales unsupported by Intl fall back to English; plant server needs HTTPS (Web Crypto).

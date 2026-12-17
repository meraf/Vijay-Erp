Chapter 15 (partial). Paste into CODEBASE_MAP.md / CHAPTER_LOG.md when finished.
Exports: `@/modules/sync/config` (classify), `@/modules/sync/protocol` (sealBatch, verifyBatch, canonical), `@/modules/sync/server/apply` (applyBatch).
Every new table needs a class in config.ts and a `sync_attach()` call in its migration.

# Requirement matrix (first pass)
"Logic only" = module code exists, but users cannot reach it. Checked by folder listing and the test suite, not end to end.

| Requirement | Status | Path |
|---|---|---|
| 3.1 Inventory | Logic only | src/modules/inventory |
| 3.2 Weighbridge, OCR, cameras | Logic only; no device gateway or OCR worker | src/modules/{weighbridge,ocr,cameras} |
| 3.3 Batches and traceability | Logic only; label defect fixed | src/modules/batches |
| 3.4 Quality and certificates | Logic only | src/modules/quality |
| 3.5 Attendance and payroll | Logic only | src/modules/{attendance,payroll} |
| 3.6 Roles and audit trail | Partial; no login or user management | src/modules/audit |
| 4 Offline PWA and sync | Partial; no PWA | src/modules/offline, src/app/api/sync |
| 4 Backups | Done; drill passed | scripts/backup.mjs, scripts/restore.mjs |
| Screens, settings UI, printing from UI | Missing | none |
| Four languages | Partial; no UI and no i18n:check | messages/ |
| Vercel and server deployment | Missing | none |

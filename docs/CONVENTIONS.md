# Conventions

## Offline writes (Chapter 4)
Module forms write through `useOfflineMutation`, never a bare `fetch`.

```ts
const [recordId] = useState(newId); // once per form, so a double submit cannot make two records
const save = useOfflineMutation<Values>({
  request: (values) => ({
    route: '/api/<module>/records',
    method: 'POST',
    body: { id: recordId, ...values },
    orderKey: `<module>:${recordId}`,   // create, then edit, then close stay in order
    entity: { type: '<module>' },       // queries keyed ['<module>', ...] are refreshed
    label: t('outboxLabel'),
    blobIds,
  }),
  onSaved: (result) => { /* result.status is 'sent' or 'queued' */ },
});
// save.error is an OfflineError: translate save.error.code with save.error.params
```

Photos: `queueBlobUpload(await encodeJpegUnder(file), { route, fileName, label, fields: { recordId }, holdForRecord: true })`, then put the returned id in `blobIds`. Use `holdForRecord: false` only for a standalone file, and never list it in `blobIds`.

Rules:
- Every POST, PUT, PATCH and DELETE that the outbox can reach, including uploads, must be idempotent.
- Human numbers come only from the server (`allocateNumber()`). While `status === 'queued'`, show `offline.pendingNumber`.
- Never queue sign-in, password or secret-bearing requests: queued bodies are stored unencrypted on the device.
- Discarding needs a confirmation in the UI. Nothing else removes unsent work.

## PDFs and exports (Chapter 5)
- A document is a component: `<PdfDocument><PdfPage>...</PdfPage></PdfDocument>`, rendered only with `renderPdf`.
- All text goes through `ScriptText`, never react-pdf's `Text`. Set font sizes on `ScriptText` itself.
- Words come from `useT()` with full keys (`'weighbridge.report.gross'`). Company and master data names go through `localizedName`.
- Human document numbers come from `allocateNumber()` and are passed as `documentNumber`.
- A report is a `defineReport()` entry in the module's `reports.ts`; its `query` yields rows with names already localized for `ctx.locale`.
- After changing anything under `print/`, run `npm run pdf:selftest` and LOOK at the Hindi and Amharic pages. Text extraction cannot show clipped or overlapping text.

## How to add a module
1. Folder `src/modules/<module>/` with `lib/` (pure rules, zod schemas, no I/O, unit tested), `server/` (services `fn(tx, input, { actor })`) and the convention files you need.
2. `permissions.ts`: `export const permissions = [{ key: '<module>.view', group: '<module>' }, ...]` and `export const roleGrants = { store_keeper: [...], manager: [...] }`. Keys are `<module>.<action>`.
3. `nav.ts`: `export const nav: NavItem[] = [{ id: '<module>.list', labelKey: '<module>.nav.list', href: '/<module>', icon: 'Boxes', group: 'operations', order: 20, permission: '<module>.view' }]`. `settings.ts`, `dashboard.ts`, `search.ts`, `reports.ts` follow the types in `src/lib/registry-types.ts`. Anything an admin may change is a `SettingDef`, never a constant in code.
4. Namespace `messages/{en,hi,am,om}/<module>.json` with identical keys. Use full nested paths: `<module>.nav.*`, `<module>.errors.<code>`, `<module>.settings.*`.
5. Migration `db/migrations/<N><NN>_<name>.sql`: Chapter N owns N00-N99; take the next free number in the range and never edit an applied file.
6. Errors: a module error class with `code`, `params`, `status`; add `<module>.errors.<code>` in four languages. Services throw it; `apiRoute` turns it into the envelope; the UI shows the translated text.
7. Run `npm run registries && npm run i18n:check && npx tsc --noEmit && npm test`.

## How to add a screen
1. Route file `src/app/[locale]/(app)/<module>/<screen>/page.tsx`. Server component: read `params`, `hasLocale(routing.locales, locale)` else `notFound()`, `setRequestLocale(locale)`, load data, render a client component for anything interactive.
2. Text only through `useTranslations('<module>')` (or `getTranslations` on the server). No literals in JSX, no sentence concatenation: use ICU placeholders and plurals (`{count, plural, one {# bag} other {# bags}}`).
3. Build with `@/components/ui`: `FormField` for every input (it wires label, hint, error and `aria-describedby`; `error` is an i18n code), `NumberField` for quantities (value is a decimal string), `Select` or `Combobox` for choices, `SegmentedControl` for big operator choices, `Dialog` for edits, `Sheet` for filters, `StatusPill` for record state, `EmptyState` when a list is empty, `Skeleton` while loading.
4. Every list has search, filter, sort and pagination, and shows loading, empty and error states.
5. Feedback: `toast({ title, tone: 'success' })` after a save; `const confirm = useConfirm(); if (!(await confirm({ title, description, tone: 'danger' }))) return;` before anything destructive.
6. Writes use `useOfflineMutation` (section above); show the server number only once it exists (`offline.pendingNumber` while queued).
7. Layout for 360 px phones first, touch targets of at least 44 px, check dark mode, and check a long Amharic or Hindi string in each label. Look at the screen in `/hi` and `/am`, not only `/en`.
8. Component tests next to the component (`// @vitest-environment jsdom`, `renderWithIntl` from `src/test/render.tsx`; add the namespace your component uses to that helper's messages).


## ROLE MATRIX
Derived from the code on 2026-12-25 (menu entries); the owner should confirm it. Full page and permission tables: `AUDIT_ROLES.md`.

|  | admin | manager | supervisor | store_keeper | weighbridge_operator | production | quality_technician | qc_manager | hr | auditor |
|---|---|---|---|---|---|---|---|---|---|---|
| /admin/roles | yes | yes | - | - | - | - | - | - | - | yes |
| /admin/users | yes | yes | - | - | - | - | - | - | - | yes |
| /attendance | yes | yes | yes | - | - | - | - | - | yes | yes |
| /attendance/approvals | yes | yes | yes | - | - | - | - | - | yes | - |
| /attendance/corrections | yes | yes | yes | - | - | - | - | - | yes | yes |
| /attendance/devices | yes | - | - | - | - | - | - | - | yes | - |
| /attendance/manual | yes | yes | yes | - | - | - | - | - | yes | - |
| /attendance/sheets | yes | yes | yes | - | - | - | - | - | yes | - |
| /attendance/unmatched | yes | yes | yes | - | - | - | - | - | yes | yes |
| /audit | yes | yes | - | - | - | - | - | - | - | yes |
| /batches | yes | yes | yes | yes | - | yes | yes | yes | - | yes |
| /batches/trace | yes | yes | yes | - | - | yes | yes | yes | - | yes |
| /cameras | yes | yes | yes | - | yes | - | - | - | - | yes |
| /dashboard | yes | yes | yes | - | - | - | - | - | - | yes |
| /help | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| /inventory/adjust | yes | yes | yes | - | - | - | - | - | - | - |
| /inventory/alerts | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /inventory/counts | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /inventory/dispatch | yes | yes | yes | yes | - | - | - | - | - | - |
| /inventory/receive | yes | yes | yes | yes | - | - | - | - | - | - |
| /inventory/stock | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /masterdata/items | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /masterdata/parties | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /masterdata/units | yes | yes | yes | yes | yes | yes | - | - | - | yes |
| /people/employees | yes | yes | - | - | - | - | - | - | yes | yes |
| /people/shifts | yes | - | - | - | - | - | - | - | yes | - |
| /quality/approvals | yes | yes | - | - | - | - | - | yes | - | - |
| /quality/certificates | yes | yes | - | - | - | - | yes | yes | - | yes |
| /quality/held | yes | yes | - | - | - | - | yes | yes | - | yes |
| /quality/inspections | yes | yes | - | - | - | - | yes | yes | - | yes |
| /quality/templates | yes | yes | - | - | - | - | - | yes | - | - |
| /reports | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| /settings | yes | yes | - | - | - | - | - | - | - | yes |
| /settings/company | yes | yes | - | - | - | - | - | - | - | yes |
| /settings/numbering | yes | yes | - | - | - | - | - | - | - | yes |
| /setup-assistant | yes | yes | - | - | - | - | - | - | - | yes |
| /sync | yes | yes | - | - | - | - | - | - | - | yes |
| /system | yes | yes | - | - | - | - | - | - | - | - |
| /system/backups | yes | - | - | - | - | - | - | - | - | - |
| /system/ocr-lab | yes | yes | - | - | - | - | - | - | - | - |
| /system/pdf-selftest | yes | yes | - | - | - | - | - | - | - | - |
| /weighbridge/drivers | yes | yes | yes | - | yes | - | - | - | - | yes |
| /weighbridge/gate | yes | yes | yes | - | yes | - | - | - | - | - |
| /weighbridge/history | yes | yes | yes | - | - | - | - | - | - | yes |
| /weighbridge/integrity | yes | yes | - | - | - | - | - | - | - | yes |
| /weighbridge/on-site | yes | yes | yes | - | yes | - | - | - | - | yes |
| /weighbridge/transactions | yes | yes | yes | - | yes | - | - | - | - | yes |
| /weighbridge/vehicles | yes | yes | yes | - | yes | - | - | - | - | yes |


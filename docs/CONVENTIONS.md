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

import { apiRoute } from '@/lib/api/route';
import { getCompanyProfile } from '@/modules/company/server';
import { rows, sql } from '@/modules/inventory/server/sql';
import { localizedName } from '@/modules/masterdata/lib/names';
import { pdfResponse } from '@/modules/print/server/response';
import type { Locale } from '@/modules/print/lib/types';
import { LOCALES } from '@/modules/print/lib/types';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting } from '@/modules/settings/server';
import { db } from '@/db/client';
import { contentDisposition } from '@/modules/print/lib/filename';
import {
  createBody, idParams, issueBody, labelsQuery, listQuery, lotTraceQuery, outputBody, parseBundleSelection, printedBody, reverseBody, reverseParams, scanQuery,
  statusBody, updateBody,
} from '../lib/api-schemas';
import { batchSettingsSchema } from '../lib/schema';
import { parseLabelCode } from '../lib/label';
import { allowedTargets } from '../lib/transitions';
import { BatchError, STATUS_OVERRIDE_PERMISSION } from '../lib/types';
import { createBatch, getBatch, getBatchByNumber, listBatches, listBundles, listConsumptions, listOutputs, listStatusEvents, updateBatchDetails } from './batches';
import { issueToBatch, reverseConsumption } from './issue';
import { labelSize, loadLabelData, markLabelsPrinted, renderLabelsPdf, renderLabelsZpl } from './labels';
import { recordOutput, reverseOutput } from './output';
import { loadBatchSettings, saveBatchSettings } from './settings';
import { setBatchStatus } from './status';
import { getBatchTrace, getLotTrace } from './trace';

/**
 * Every handler runs through `apiRoute`: session, permission, zod, idempotency (`X-Client-Mutation-Id`), one transaction for writes
 * and the `{ ok, data | error }` envelope. Business failures are `BatchError`s, translated by the UI as `batches.errors.<code>`.
 * The server re-checks every permission; the UI only hides what a role may not do.
 */
const VIEW = { permission: 'batches.view' } as const;
const write = (permission: string) => ({ permission, withTx: true }) as const;
const notFound = () => new BatchError('batch_not_found', {}, 404);

async function timeZone(): Promise<string> {
  const zone = await getSetting<string>(db as never, LOCALIZATION_KEYS.timeZone);
  return typeof zone === 'string' && zone ? zone : 'UTC';
}
const pickLocale = (asked: string | undefined, fallback: string): Locale =>
  ((LOCALES as readonly string[]).includes(asked ?? '') ? asked : (LOCALES as readonly string[]).includes(fallback) ? fallback : 'en') as Locale;

// ---------- reads ----------
/** GET /api/batches -> { rows, total, page, pageSize }. */
export const listRoute = apiRoute({ ...VIEW, query: listQuery }, async (c) => {
  const { page, pageSize, sort, dir, ...filters } = c.query;
  const result = await listBatches(filters, { limit: pageSize, offset: (page - 1) * pageSize, sort, direction: dir, tx: c.tx });
  return { ...result, page, pageSize };
});

/** GET /api/batches/[id] -> batch with its history, issues, outputs, bundles and the status moves this user may make. */
export const detailRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const batch = await getBatch(c.params.id, { tx: c.tx });
  if (!batch) throw notFound();
  const [events, consumptions, outputs, bundles] = await Promise.all([
    listStatusEvents(batch.id, { tx: c.tx }),
    listConsumptions(batch.id, { tx: c.tx }),
    listOutputs(batch.id, { tx: c.tx }),
    listBundles(batch.id, { includeVoided: true, tx: c.tx }),
  ]);
  const canOverride = c.actor.can(STATUS_OVERRIDE_PERMISSION);
  const targets = allowedTargets(batch.status, { source: 'user', canOverride });
  return { batch, events, consumptions, outputs, bundles, allowedStatuses: targets, canOverride };
});

/** GET /api/batches/settings -> shifts, label size, custom fields and switches (needed by the forms). */
export const settingsGetRoute = apiRoute(VIEW, (c) => loadBatchSettings(c.tx));
/** PUT /api/batches/settings (all values together). `settings.manage`. */
export const settingsSaveRoute = apiRoute({ ...write('settings.manage'), body: batchSettingsSchema }, (c) => saveBatchSettings(c.tx, c.body, { actor: c.actor, now: c.now }));

// ---------- writes ----------
/** POST /api/batches. The batch number is allocated inside `createBatch` with `allocateContextNumber`. */
export const createRoute = apiRoute({ ...write('batches.create'), body: createBody, successStatus: 201 }, async (c) =>
  createBatch(c.tx, { ...c.body, actor: c.actor, clientMutationId: c.mutationId, now: c.now, timeZone: await timeZone() }));

/** PATCH /api/batches/[id] { heatNumber, rollingBatchRef, line, notes, customFields }. */
export const updateRoute = apiRoute({ ...write('batches.create'), params: idParams, body: updateBody }, (c) => updateBatchDetails(c.tx, c.params.id, { ...c.body, actor: c.actor, now: c.now }));

/**
 * POST /api/batches/[id]/status { to, reason }. Flow moves need create/issue/output; hold, release, reject and reopen need
 * `batches.status_override` (checked again by the engine through `actor.can`) and a reason.
 */
export const statusRoute = apiRoute({ anyOf: ['batches.create', 'batches.issue', 'batches.output', STATUS_OVERRIDE_PERMISSION], withTx: true, params: idParams, body: statusBody }, (c) =>
  setBatchStatus(c.tx, c.params.id, c.body.to, { actor: c.actor, reason: c.body.reason, source: 'user', now: c.now }));

/** POST /api/batches/[id]/issue { lines: [{ itemId, quantity, unit?, lotPicks?, notes? }] }. `batches.issue`. */
export const issueRoute = apiRoute({ ...write('batches.issue'), params: idParams, body: issueBody, successStatus: 201 }, (c) =>
  issueToBatch(c.tx, { ...c.body, batchId: c.params.id, actor: c.actor, clientMutationId: c.mutationId, now: c.now }));

/** POST /api/batches/consumptions/[id]/reverse { reason }. `batches.issue`. */
export const reverseConsumptionRoute = apiRoute({ ...write('batches.issue'), params: reverseParams, body: reverseBody, successStatus: 201 }, (c) =>
  reverseConsumption(c.tx, c.params.id, c.body.reason, { actor: c.actor, clientMutationId: c.mutationId, now: c.now }));

/** POST /api/batches/[id]/output { quantity, unit, pieces, bundles?, completeBatch, notes }. `batches.output`. */
export const outputRoute = apiRoute({ ...write('batches.output'), params: idParams, body: outputBody, successStatus: 201 }, (c) =>
  recordOutput(c.tx, { ...c.body, batchId: c.params.id, actor: c.actor, clientMutationId: c.mutationId, now: c.now }));

/** POST /api/batches/outputs/[id]/reverse { reason }. `batches.output`. */
export const reverseOutputRoute = apiRoute({ ...write('batches.output'), params: reverseParams, body: reverseBody, successStatus: 201 }, (c) =>
  reverseOutput(c.tx, c.params.id, c.body.reason, { actor: c.actor, clientMutationId: c.mutationId, now: c.now }));

// ---------- labels ----------
/**
 * GET /api/batches/[id]/labels?format=pdf|zpl&batch=1&bundles=all|<id>,<id>[&locale&disposition]. `batches.labels`.
 * PDF is rendered in the chosen language; ZPL is always English/ASCII (a label printer cannot draw other scripts).
 * Reading does not count as printing: the screen calls `POST .../labels/printed` after the operator confirms.
 */
export const labelsRoute = apiRoute(
  { permission: 'batches.labels', params: idParams, query: labelsQuery, rateLimit: { limit: 60, windowSeconds: 300, per: 'user', name: 'batches.labels' } },
  async (c) => {
    let bundles: 'all' | string[] | undefined;
    try { bundles = parseBundleSelection(c.query.bundles); } catch { throw new BatchError('bundle_not_found', {}, 404); }
    const locale = c.query.format === 'zpl' ? 'en' : pickLocale(c.query.locale, c.user.locale);
    const company = await getCompanyProfile(locale, c.tx);
    const companyName = company ? localizedName({ names: company.tradeName ?? company.legalName }, locale) : '';
    const zone = await timeZone();
    const labels = await loadLabelData(c.tx, { batchId: c.params.id, batch: c.query.batch, bundles }, { locale, timeZone: zone, company: companyName });
    const size = await labelSize(c.tx);
    if (c.query.format === 'zpl') {
      const { zpl, fileName } = renderLabelsZpl(labels, size);
      return new Response(zpl, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': contentDisposition(fileName, 'attachment'),
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const { pdf, fileName } = await renderLabelsPdf(labels, size, { locale, timeZone: zone });
    return pdfResponse(pdf, { fileName, disposition: c.query.disposition ?? 'inline' });
  },
);

/** POST /api/batches/[id]/labels/printed { batch, bundleIds } -> counts the print on the batch and bundles (audited). */
export const labelsPrintedRoute = apiRoute({ ...write('batches.labels'), params: idParams, body: printedBody }, async (c) => {
  await markLabelsPrinted(c.tx, { batchId: c.params.id, batch: c.body.batch, bundleIds: c.body.bundleIds }, { actor: c.actor, now: c.now });
  return { printed: true };
});

// ---------- traceability ----------
/** GET /api/batches/[id]/trace -> lots that went in (backward) and dispatches that left (forward). `batches.trace`. */
export const batchTraceRoute = apiRoute({ permission: 'batches.trace', params: idParams }, (c) => getBatchTrace(c.params.id, { tx: c.tx }));
/** GET /api/batches/trace/lot?lotId=|lotNo= -> which batches used the lot and where their product went. */
export const lotTraceRoute = apiRoute({ permission: 'batches.trace', query: lotTraceQuery }, (c) =>
  getLotTrace(c.query.lotId ? { lotId: c.query.lotId } : { lotNo: c.query.lotNo! }, { tx: c.tx }));
/** GET /api/batches/trace/weighbridge/[id] -> every lot received on this weighbridge ticket and what became of it. */
export const weighbridgeTraceRoute = apiRoute({ permission: 'batches.trace', params: idParams }, (c) => getLotTrace({ weighbridgeTransactionId: c.params.id }, { tx: c.tx }));

// ---------- scan ----------
/** GET /api/batches/scan?code=RBR:B:<no> | RBR:D:<no> | <typed number> -> { kind, batch, bundle }. `batches.view`. */
export const scanRoute = apiRoute({ ...VIEW, query: scanQuery }, async (c) => {
  const parsed = parseLabelCode(c.query.code);
  if (!parsed) throw new BatchError('code_not_found', {}, 404);
  if (parsed.kind !== 'bundle') {
    const batch = await getBatchByNumber(parsed.no, { tx: c.tx });
    if (batch) return { kind: 'batch' as const, batch, bundle: null };
    if (parsed.kind === 'batch') throw new BatchError('code_not_found', {}, 404);
  }
  const found = await rows<{ id: string; bundleNo: string; batchId: string; pieces: number; weightKg: string; lengthM: string | null }>(c.tx, sql`
    SELECT id, bundle_no AS "bundleNo", batch_id AS "batchId", pieces, weight_kg AS "weightKg", length_m AS "lengthM"
    FROM batch_bundles WHERE bundle_no = ${parsed.no} AND voided_at IS NULL LIMIT 1`);
  const bundle = found[0];
  const batch = bundle ? await getBatch(bundle.batchId, { tx: c.tx }) : null;
  if (!bundle || !batch) throw new BatchError('code_not_found', {}, 404);
  return { kind: 'bundle' as const, batch, bundle };
});

import { formatDate, formatNumber } from '@/lib/format';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName } from '@/modules/masterdata/lib/names';
import { safeFileName } from '@/modules/print/lib/filename';
import type { Locale } from '@/modules/print/lib/types';
import { renderPdf } from '@/modules/print/server/render';
import { LabelsDocument } from '../pdf/labels-document';
import { batchQrPayload, bundleQrPayload, labelCode, type LabelData, type LabelSize } from '../lib/label';
import { buildZpl, type ZplLabelInput } from '../lib/zpl';
import { pdfT } from '@/modules/print/pdf/translate';
import { BatchError, type Actor } from '../lib/types';
import { getBatch, listBundles } from './batches';
import { loadBatchSettings } from './settings';
import { iso } from './util';

export interface LabelRequest {
  batchId: string;
  /** Print the label of the batch itself. */
  batch?: boolean;
  /** 'all' = every live bundle; or the ids of the bundles to print. */
  bundles?: 'all' | string[];
}
export interface LabelContext {
  locale: Locale;
  timeZone: string;
  /** Company name already localized (from the company profile). */
  company: string;
}

/** The text of each requested label, formatted for `ctx.locale`. Order: the batch label first, then bundles by number. */
export async function loadLabelData(tx: Executor, req: LabelRequest, ctx: LabelContext): Promise<LabelData[]> {
  const batch = await getBatch(req.batchId, { tx });
  if (!batch) throw new BatchError('batch_not_found', {}, 404);
  const { locale } = ctx;
  const calendarDay = (d: string) => formatDate(`${d}T00:00:00Z`, { locale, timeZone: 'UTC' });
  const product = localizedName(batch.product, locale) || batch.product.code;
  const common = {
    company: ctx.company,
    product,
    productCode: batch.product.code,
    size: batch.product.diameterMm ? `${formatNumber(batch.product.diameterMm, { locale })} mm` : '',
    grade: batch.product.grade ?? '',
    batchNo: batch.batchNo,
    heatNo: batch.heatNumber ?? '',
    date: calendarDay(batch.productionDate),
  };
  const labels: LabelData[] = [];
  if (req.batch) {
    labels.push({
      ...common, kind: 'batch', bundleNo: null, qrPayload: batchQrPayload(batch.batchNo),
      weight: `${formatNumber(batch.producedQtyBase, { locale })} ${batch.product.baseUnit}`, pieces: batch.pieces ? formatNumber(String(batch.pieces), { locale, decimals: 0 }) : '', length: '',
    });
  }
  if (req.bundles) {
    const all = await listBundles(req.batchId, { tx });
    const wanted = req.bundles === 'all' ? all : all.filter((b) => (req.bundles as string[]).includes(b.id));
    if (req.bundles !== 'all' && wanted.length !== new Set(req.bundles).size) throw new BatchError('bundle_not_found', {}, 404);
    for (const bundle of wanted) {
      labels.push({
        ...common, kind: 'bundle', bundleNo: bundle.bundleNo, qrPayload: bundleQrPayload(bundle.bundleNo),
        weight: `${formatNumber(bundle.weightKg, { locale })} kg`, pieces: formatNumber(String(bundle.pieces), { locale, decimals: 0 }),
        length: bundle.lengthM ? `${formatNumber(bundle.lengthM, { locale })} m` : '',
      });
    }
  }
  if (labels.length === 0) throw new BatchError('nothing_to_print', {}, 409);
  return labels;
}

/** Label size from Settings, unless the caller passes one. */
export async function labelSize(tx: Executor): Promise<LabelSize> {
  return (await loadBatchSettings(tx)).label;
}

export async function renderLabelsPdf(labels: LabelData[], size: LabelSize, ctx: Pick<LabelContext, 'locale' | 'timeZone'>): Promise<{ pdf: Buffer; fileName: string }> {
  const title = pdfT(ctx.locale, labels[0]!.kind === 'bundle' ? 'labels.title.bundle' : 'labels.title.batch');
  const pdf = await renderPdf(<LabelsDocument labels={labels} size={size} title={title} />, { locale: ctx.locale, copies: 1, timeZone: ctx.timeZone });
  return { pdf, fileName: safeFileName(`${labels[0]!.batchNo}-${title}.pdf`) };
}

/** English captions: a ZPL printer draws ASCII only. */
export const ZPL_CAPTIONS = { batch: 'BATCH', heat: 'HEAT', bundle: 'BUNDLE', weight: 'WEIGHT', pieces: 'PIECES', date: 'DATE' } as const;

/**
 * ZPL for label printers (203 dpi unless told otherwise). Pass labels loaded with locale 'en':
 * characters a ZPL printer cannot draw (Devanagari, Ethiopic) become '?', so other scripts should use the PDF.
 */
export function renderLabelsZpl(labels: LabelData[], size: LabelSize, dpi = 203): { zpl: string; fileName: string } {
  const zpl = labels.map((label) => {
    const input: ZplLabelInput = {
      company: label.company, product: label.product, size: label.size, grade: label.grade, batchNo: label.batchNo, heatNo: label.heatNo, bundleNo: label.bundleNo,
      weight: label.weight, pieces: label.pieces, date: label.date, qrPayload: label.qrPayload, humanCode: labelCode(label), captions: ZPL_CAPTIONS,
    };
    return buildZpl(input, size, dpi);
  }).join('');
  return { zpl, fileName: safeFileName(`${labels[0]!.batchNo}-labels.zpl`) };
}

/** Counts a print (audited) so the register can show whether bundles are labelled. Pass the bundle ids that were printed. */
export async function markLabelsPrinted(tx: Executor, input: { batchId: string; batch?: boolean; bundleIds?: string[] }, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<void> {
  const now = ctx.now ?? new Date();
  const found = await rows<{ batchNo: string }>(tx, sql`SELECT batch_no AS "batchNo" FROM production_batches WHERE id = ${input.batchId}::uuid`);
  if (found.length === 0) throw new BatchError('batch_not_found', {}, 404);
  if (input.batch) await tx.execute(sql`UPDATE production_batches SET labels_printed = labels_printed + 1 WHERE id = ${input.batchId}::uuid`);
  if (input.bundleIds?.length) {
    await tx.execute(sql`
      UPDATE batch_bundles SET label_printed_count = label_printed_count + 1
      WHERE batch_id = ${input.batchId}::uuid AND id IN (SELECT (jsonb_array_elements_text(${jsonb(input.bundleIds)}))::uuid)`);
  }
  await ports.writeAudit(tx, {
    action: 'batches.labels.print', entityType: 'production_batch', entityId: input.batchId,
    summary: { batchNo: found[0]!.batchNo, batch: input.batch === true, bundles: input.bundleIds?.length ?? 0, at: iso(now) }, actor: ctx.actor, at: now,
  });
}

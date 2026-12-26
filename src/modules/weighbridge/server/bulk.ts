import { safeFileName } from '@/modules/print/lib/filename';
import { recordPrint, type PrintAuditCtx } from '@/modules/print/server/audit';
import type { Locale } from '@/modules/print/lib/types';
import type { Executor } from '@/modules/inventory/server/sql';
import { zipStore } from '@/lib/zip';
import { WeighbridgeError } from '../lib/constants';
import { PRINT_ENTITY, printDecision } from '../lib/print';
import { generateCombined, generateReport } from '../pdf/generate';
import { getReportData, type ReportData } from './detail';
import { countPrints } from './history';

export interface BulkInput { ids: string[]; format: 'pdf' | 'zip'; locale: Locale; canReprint: boolean; baseUrl: string }
export interface BulkFile { body: Buffer; fileName: string; contentType: string; count: number }

/**
 * The full reports of several closed visits as one PDF, or as a ZIP with one PDF each. Each visit counts as issued, so
 * the reprint rule of single printing applies to every one of them: without the right, none may have been issued before.
 */
export async function bulkReports(tx: Executor, input: BulkInput, ctx: PrintAuditCtx): Promise<BulkFile> {
  const found: ReportData[] = [];
  for (const id of new Set(input.ids)) {
    const data = await getReportData(id, { tx });
    if (!data) throw new WeighbridgeError('report_not_found', {}, 404);
    if (data.status !== 'closed') throw new WeighbridgeError('report_not_ready', {}, 409);
    found.push(data);
  }
  found.sort((a, b) => new Date(a.closedAt!).getTime() - new Date(b.closedAt!).getTime() || a.reportNo.localeCompare(b.reportNo));

  const visits: { data: ReportData; watermark?: 'reprint' }[] = [];
  let refused = 0;
  for (const data of found) {
    const decision = printDecision(await countPrints(tx, PRINT_ENTITY.full, data.id), input.canReprint);
    if (!decision.allowed) refused++;
    visits.push({ data, watermark: decision.watermark });
  }
  if (refused) throw new WeighbridgeError('bulk_reprint_not_allowed', { count: refused }, 403);

  let body: Buffer;
  if (input.format === 'pdf') {
    body = await generateCombined(visits, { locale: input.locale, baseUrl: input.baseUrl, tx });
  } else {
    const files = [];
    for (const { data, watermark } of visits) {
      const pdf = await generateReport(data, { locale: input.locale, kind: 'full', watermark, archive: 'first', userId: ctx.actor.userId, baseUrl: input.baseUrl, tx });
      files.push({ name: `${safeFileName(data.reportNo)}.pdf`, body: pdf });
    }
    body = zipStore(files, ctx.now);
  }
  // Last, because the audit chain takes a lock every other write waits for.
  for (const { data } of visits) await recordPrint(tx, { entityType: PRINT_ENTITY.full, entityId: data.id, copies: 1, locale: input.locale, mode: 'download' }, ctx);
  const day = ctx.now.toISOString().slice(0, 10);
  return { body, count: visits.length, fileName: `weighbridge-reports-${day}.${input.format}`, contentType: input.format === 'pdf' ? 'application/pdf' : 'application/zip' };
}

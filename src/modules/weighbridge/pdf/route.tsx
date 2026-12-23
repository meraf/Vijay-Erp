import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { pdfResponse } from '@/modules/print/server/response';
import { WeighbridgeError } from '../lib/constants';
import { PRINT_ENTITY, printDecision } from '../lib/print';
import { getReportData } from '../server/detail';
import { countPrints } from '../server/history';
import { generateReport } from './generate';

export const reportRoute = apiRoute(
  {
    permission: 'weighbridge.view',
    params: z.object({ id: z.uuid() }),
    query: printQuerySchema.extend({ kind: z.enum(['full', 'arrival_slip']).default('full') }),
    rateLimit: { limit: 30, windowSeconds: 300, per: 'user', name: 'weighbridge.report' },
  },
  async (c) => {
    const { locale = 'en', copies = 1, kind, paper, disposition } = c.query;
    const data = await getReportData(c.params.id);
    if (!data) throw new WeighbridgeError('report_not_found', {}, 404);
    const ready = kind === 'full' ? data.status === 'closed' : data.passes.some((p) => p.kind === 'arrival');
    if (!ready) throw new WeighbridgeError('report_not_ready', {}, 409);
    const decision = printDecision(await countPrints(c.tx, PRINT_ENTITY[kind], data.id), c.actor.can('weighbridge.reprint'));
    if (!decision.allowed) throw new WeighbridgeError('reprint_not_allowed', {}, 403);
    const pdf = await generateReport(data, {
      locale, kind, copies, paper, watermark: decision.watermark, archive: 'first',
      userId: c.actor.userId, baseUrl: new URL(c.request.url).origin,
    });
    return pdfResponse(pdf, { fileName: `${data.reportNo.replace(/[^\w.-]+/g, '-')}-${kind}.pdf`, disposition });
  },
);

import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { pdfResponse } from '@/modules/print/server/response';
import { getReportData } from '../server/detail';
import { generateReport } from './generate';
import { WeighbridgeError } from '../lib/constants';

export const reportRoute = apiRoute(
  {
    permission: 'weighbridge.view',
    params: z.object({ id: z.uuid() }),
    query: z.object({ locale: z.enum(['en', 'hi', 'am', 'om']).default('en'), copies: z.enum(['1', '2']).default('1'), kind: z.enum(['full', 'arrival_slip']).default('full') }),
    rateLimit: { limit: 30, windowSeconds: 300, per: 'user', name: 'weighbridge.report' },
  },
  async (c) => {
    const { locale, kind } = c.query;
    const data = await getReportData(c.params.id);
    if (!data) throw new WeighbridgeError('report_not_found', {}, 404);
    if (!data.passes.some((p) => p.kind === (kind === 'full' ? 'departure' : 'arrival'))) throw new WeighbridgeError('report_not_ready', {}, 409);
    const pdf = await generateReport(data, { locale, kind, copies: c.query.copies === '2' ? 2 : 1, userId: c.actor.userId, baseUrl: new URL(c.request.url).origin });
    return pdfResponse(pdf, { fileName: `${data.reportNo.replace(/[^\w.-]+/g, '-')}-${kind}.pdf` });
  },
);

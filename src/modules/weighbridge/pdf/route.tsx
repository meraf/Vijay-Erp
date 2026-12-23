import sharp from 'sharp';
import { z } from 'zod';
import { getStorage } from '@/adapters/storage';
import { apiRoute } from '@/lib/api/route';
import { getPrintOptions } from '@/modules/company/server/print-options';
import { renderPdf } from '@/modules/print/server/render';
import { saveGeneratedDocument } from '@/modules/print/server/documents';
import { pdfResponse } from '@/modules/print/server/response';
import { getReportData } from '../server/detail';
import { WeighbridgeError } from '../lib/constants';
import { buildReportModel } from './model';
import { ReportDocument, type Photos } from './ReportDocument';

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
    const options = await getPrintOptions(locale, { copies: c.query.copies === '2' ? 2 : 1, documentNumber: data.reportNo });
    const model = buildReportModel(data, { locale, kind, timeZone: options.timeZone ?? 'UTC' });
    const storage = getStorage();
    const photos: Photos = {};
    await Promise.all(model.passes.flatMap((p) => p.images.map(async (i) => {
      if (!i.key) return;
      try {
        photos[`${p.kind}:${i.slot}`] = await sharp(await storage.get(i.key)).rotate().resize({ width: 800, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
      } catch (error) {
        console.error('report photo unreadable', i.key, error); // the PDF says so in place of the photo
      }
    })));
    const url = `${new URL(c.request.url).origin}/${locale}/weighbridge/transactions/${data.id}/review`;
    const pdf = await renderPdf(<ReportDocument model={model} photos={photos} url={url} />, options);
    await saveGeneratedDocument({ kind: 'weighbridge_report', entityType: kind === 'full' ? 'weighbridge_transaction' : 'weighbridge_arrival_slip', entityId: data.id, locale, body: pdf, createdBy: c.actor.userId }, { storage });
    return pdfResponse(pdf, { fileName: `${data.reportNo.replace(/[^\w.-]+/g, '-')}-${kind}.pdf` });
  },
);

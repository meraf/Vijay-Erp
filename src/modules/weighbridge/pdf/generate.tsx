import sharp from 'sharp';
import { getStorage } from '@/adapters/storage';
import { getPrintOptions } from '@/modules/company/server/print-options';
import type { Executor } from '@/modules/inventory/server/sql';
import { renderPdf } from '@/modules/print/server/render';
import { saveGeneratedDocument, type DocumentDeps } from '@/modules/print/server/documents';
import type { ReportData } from '../server/detail';
import { buildReportModel, type ReportKind } from './model';
import { ReportDocument, type Photos } from './ReportDocument';

export interface GenerateOptions { locale: 'en' | 'hi' | 'am' | 'om'; kind: ReportKind; copies?: 1 | 2; userId: string | null; baseUrl: string; tx?: Executor }

/** Renders the arrival slip or full report, stores it as the next document version and returns the PDF. */
export async function generateReport(data: ReportData, { locale, kind, copies = 1, userId, baseUrl, tx }: GenerateOptions): Promise<Buffer> {
  const options = await getPrintOptions(locale, { copies, documentNumber: data.reportNo }, tx);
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
  const url = `${baseUrl}/${locale}/weighbridge/transactions/${data.id}/review`;
  const pdf = await renderPdf(<ReportDocument model={model} photos={photos} url={url} />, options);
  await saveGeneratedDocument(
    { kind: 'weighbridge_report', entityType: kind === 'full' ? 'weighbridge_transaction' : 'weighbridge_arrival_slip', entityId: data.id, locale, body: pdf, createdBy: userId },
    { storage, tx: tx as DocumentDeps['tx'] },
  );
  return pdf;
}

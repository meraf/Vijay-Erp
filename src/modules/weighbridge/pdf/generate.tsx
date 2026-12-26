import sharp from 'sharp';
import { getStorage } from '@/adapters/storage';
import { getPrintOptions } from '@/modules/company/server/print-options';
import { db } from '@/db/client';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { renderPdf } from '@/modules/print/server/render';
import { saveGeneratedDocument, type DocumentDeps } from '@/modules/print/server/documents';
import { PRINT_ENTITY } from '../lib/print';
import type { ReportData } from '../server/detail';
import { buildReportModel, type ReportKind, type ReportModel } from './model';
import { CombinedReportDocument, ReportDocument, type Photos } from './ReportDocument';

export interface GenerateOptions { locale: 'en' | 'hi' | 'am' | 'om'; kind: ReportKind; copies?: 1 | 2; userId: string | null; baseUrl: string; tx?: Executor; paper?: 'A4' | 'LETTER'; watermark?: 'reprint';
  /** `always` adds a new archive version; `first` only when this language has none yet. */
  archive?: 'always' | 'first' }

const visitUrl = (baseUrl: string, locale: string, id: string) => `${baseUrl}/${locale}/weighbridge/transactions/${id}`;

async function loadPhotos(model: ReportModel, width: number): Promise<Photos> {
  const storage = getStorage();
  const photos: Photos = {};
  await Promise.all(model.passes.flatMap((p) => p.images.map(async (i) => {
    if (!i.key) return;
    try {
      photos[`${p.kind}:${i.slot}`] = await sharp(await storage.get(i.key)).rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
    } catch (error) {
      console.error('report photo unreadable', i.key, error); // the PDF says so in place of the photo
    }
  })));
  return photos;
}

/** Several full reports in one file, each on its own pages. Nothing is archived: it is not a document of one visit. */
export async function generateCombined(visits: { data: ReportData; watermark?: 'reprint' }[], { locale, baseUrl, tx }: { locale: GenerateOptions['locale']; baseUrl: string; tx?: Executor }): Promise<Buffer> {
  const options = await getPrintOptions(locale, { copies: 1 }, tx);
  const entries = [];
  // One visit at a time, so only a few pictures are decoded at once.
  for (const { data, watermark } of visits) {
    const model = buildReportModel(data, { locale, kind: 'full', timeZone: options.timeZone ?? 'UTC' });
    // Smaller pictures than a single report: the file holds many of them.
    entries.push({ model, photos: await loadPhotos(model, 500), url: visitUrl(baseUrl, locale, data.id), watermark });
  }
  return renderPdf(<CombinedReportDocument entries={entries} />, options);
}

/** Renders the arrival slip or full report, stores it as the next document version and returns the PDF. */
export async function generateReport(data: ReportData, { locale, kind, copies = 1, userId, baseUrl, tx, paper, watermark, archive = 'always' }: GenerateOptions): Promise<Buffer> {
  const options = await getPrintOptions(locale, { copies, documentNumber: data.reportNo, ...(paper ? { paper } : {}), ...(watermark ? { watermark } : {}) }, tx);
  const model = buildReportModel(data, { locale, kind, timeZone: options.timeZone ?? 'UTC' });
  const storage = getStorage();
  const photos = await loadPhotos(model, 800);
  const url = visitUrl(baseUrl, locale, data.id);
  const pdf = await renderPdf(<ReportDocument model={model} photos={photos} url={url} />, options);
  // Only the clean single original is archived: previews, two-copy prints and reprints are not new documents.
  if (copies !== 1 || watermark) return pdf;
  const entityType = PRINT_ENTITY[kind];
  if (archive === 'first' && (await one(tx ?? (db as unknown as Executor), sql`SELECT 1 AS found FROM generated_documents
      WHERE kind = 'weighbridge_report' AND entity_type = ${entityType} AND entity_id = ${data.id} AND locale = ${locale} LIMIT 1`))) return pdf;
  await saveGeneratedDocument(
    { kind: 'weighbridge_report', entityType, entityId: data.id, locale, body: pdf, createdBy: userId },
    { storage, tx: tx as DocumentDeps['tx'] },
  );
  return pdf;
}

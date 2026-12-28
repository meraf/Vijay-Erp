import { getStorage } from '@/adapters/storage';
import { serverEnv } from '@/config/env';
import { sha256Hex } from '@/lib/hash';
import type { Locale } from '@/modules/print/lib/types';
import { getGeneratedDocument, saveGeneratedDocument } from '@/modules/print/server/documents';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkAuthenticity } from '../lib/certificate';
import { QualityError } from '../lib/types';
import { renderCertificatePdf } from './certificate-pdf';
import { loadQualitySettings } from './settings';
import type { CertificateRow } from './certificates';

/** Bump when the printed layout changes, so stored copies are rendered again. */
const LAYOUT = 2;

interface Options { locale: Locale; copies: 1 | 2; paper: 'A4' | 'LETTER'; timeZone?: string; userId: string }

/**
 * Returns the stored PDF for this certificate, status, language, paper and copy count, rendering and storing it
 * the first time. A storage failure (read-only or cleared disk) never blocks printing.
 */
export async function certificateDocument(tx: Executor, row: CertificateRow & { publicKey: string | null }, o: Options): Promise<Uint8Array> {
  // Checked before the stored copy is used: an altered record is never served.
  if (checkAuthenticity(row, row.publicKey).authenticity === 'altered') throw new QualityError('certificate_altered', {}, 409);
  const baseUrl = (await loadQualitySettings(tx)).verifyBaseUrl || serverEnv().PUBLIC_BASE_URL;
  const site = (await sha256Hex(new TextEncoder().encode(`${baseUrl}|${o.timeZone ?? ''}`))).slice(0, 8);
  const kind = `certificate.${LAYOUT}.${row.status}.${o.paper}.${o.copies}.${site}`;
  try {
    const stored = await one<{ id: string }>(tx, sql`
      SELECT id FROM generated_documents WHERE kind = ${kind} AND entity_type = 'certificate' AND entity_id = ${row.id} AND locale = ${o.locale}
      ORDER BY version DESC LIMIT 1`);
    const found = stored ? await getGeneratedDocument(stored.id, { storage: getStorage() }) : null;
    if (found) return found.body;
  } catch (error) {
    console.error('certificate document read failed', error);
  }
  const body = await renderCertificatePdf(row, row.publicKey, { ...o, baseUrl });
  try {
    await saveGeneratedDocument({ kind, entityType: 'certificate', entityId: row.id, locale: o.locale, body, createdBy: o.userId }, { storage: getStorage() });
  } catch (error) {
    console.error('certificate document not stored', error);
  }
  return body;
}

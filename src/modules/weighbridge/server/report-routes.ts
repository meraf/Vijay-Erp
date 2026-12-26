import { z } from 'zod';
import { getStorage } from '@/adapters/storage';
import { db } from '@/db/client';
import { apiRoute } from '@/lib/api/route';
import { writeAudit } from '@/modules/audit/server';
import { contentDisposition } from '@/modules/print/lib/filename';
import { printLocaleSchema } from '@/modules/print/lib/schemas';
import { recordPrint } from '@/modules/print/server/audit';
import { getGeneratedDocument } from '@/modules/print/server/documents';
import { pdfResponse } from '@/modules/print/server/response';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting } from '@/modules/settings/server';
import { serverEnv } from '@/config/env';
import { TRANSACTION_TYPES, WeighbridgeError } from '../lib/constants';
import { BULK_LIMIT } from '../lib/report-logic';
import { parseIntegrityScope } from '../lib/print';
import { bulkReports } from './bulk';
import { historyOptions, listHistory, runIntegrity } from './history';

export const reportZone = async () => (await getSetting<string>(db as never, LOCALIZATION_KEYS.timeZone)) || serverEnv().DEFAULT_TIMEZONE;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
export const scopeShape = { id: z.uuid().optional(), report: z.string().trim().max(60).optional(), from: day, to: day };

export const historyRoute = apiRoute({
  permission: 'weighbridge.reports',
  query: z.object({
    q: z.string().trim().max(100).optional(), type: z.enum(TRANSACTION_TYPES).optional(), from: day, to: day,
    party: z.uuid().optional(), material: z.uuid().optional(), operator: z.uuid().optional(),
    corrections: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    sort: z.enum(['closed_at', 'report_no', 'net_kg']).default('closed_at'), direction: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  }),
}, async (c) => {
  const { page, pageSize, sort, direction, party, material, operator, ...rest } = c.query;
  const filters = { ...rest, partyId: party, itemId: material, operatorId: operator };
  return listHistory(filters, { limit: pageSize, offset: (page - 1) * pageSize, sort, direction, timeZone: await reportZone(), tx: c.tx });
});

export const historyOptionsRoute = apiRoute({ permission: 'weighbridge.reports' }, async (c) => historyOptions({ tx: c.tx }));

/** A POST because the answer is audited as an issue of every chosen report. */
export const bulkRoute = apiRoute({
  permission: 'weighbridge.reports', withTx: true, idempotent: false,
  body: z.object({ ids: z.array(z.uuid()).min(1).max(BULK_LIMIT), format: z.enum(['pdf', 'zip']), locale: printLocaleSchema.default('en') }),
  rateLimit: { limit: 10, windowSeconds: 300, per: 'user', name: 'weighbridge.bulk' },
}, async (c) => {
  const file = await bulkReports(c.tx, { ...c.body, canReprint: c.actor.can('weighbridge.reprint'), baseUrl: new URL(c.request.url).origin }, c);
  // Streamed, because serverless hosts cap the size of buffered responses.
  return new Response(new Blob([new Uint8Array(file.body)]).stream(), {
    headers: {
      'Content-Type': file.contentType, 'Content-Disposition': contentDisposition(file.fileName, 'attachment'),
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    },
  });
});

/** A stored copy, checked against its recorded hash. Every download is audited and counts as an issue. */
export const documentRoute = apiRoute({ permission: 'weighbridge.reports', params: z.object({ id: z.uuid() }), withTx: true }, async (c) => {
  const doc = await getGeneratedDocument(c.params.id, { storage: getStorage(), tx: c.tx }).catch((error: unknown) => {
    if (error instanceof Error && error.message === 'document_tampered') throw new WeighbridgeError('document_tampered', {}, 409);
    throw error;
  });
  if (!doc || !['weighbridge_transaction', 'weighbridge_arrival_slip'].includes(doc.entityType)) throw new WeighbridgeError('document_not_found', {}, 404);
  await recordPrint(c.tx, { entityType: doc.entityType, entityId: doc.entityId, copies: 1, locale: doc.locale as 'en', mode: 'download' }, c);
  return pdfResponse(doc.body, { fileName: `weighbridge-${doc.locale}-v${doc.version}.pdf`, disposition: 'attachment' });
});

export const integrityRoute = apiRoute({
  permission: 'weighbridge.integrity', query: z.object(scopeShape), withTx: true,
  rateLimit: { limit: 20, windowSeconds: 300, per: 'user', name: 'weighbridge.integrity' },
}, async (c) => {
  const { summary, scopeId, label } = await runIntegrity(parseIntegrityScope(c.query), { actor: c.actor, timeZone: await reportZone(), tx: c.tx });
  await writeAudit(c.tx, {
    action: 'weighbridge.integrity.check', entityType: 'weighbridge_integrity', entityId: scopeId,
    summary: { ...summary.counts, digest: summary.digest }, actor: c.actor, at: c.now,
  });
  return { ...summary, scopeId, label };
});

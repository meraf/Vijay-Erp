import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { getPrintOptions } from '@/modules/company/server/print-options';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { renderPdf } from '@/modules/print/server/render';
import { pdfResponse } from '@/modules/print/server/response';
import { parseIntegrityScope } from '../lib/print';
import { runIntegrity } from '../server/history';
import { reportZone, scopeShape } from '../server/report-routes';
import { IntegrityDocument } from './IntegrityDocument';

export const integrityPdfRoute = apiRoute({
  permission: 'weighbridge.integrity', query: printQuerySchema.extend(z.object(scopeShape).shape),
  rateLimit: { limit: 20, windowSeconds: 300, per: 'user', name: 'weighbridge.integrity.pdf' },
}, async (c) => {
  const { locale = 'en', copies = 1, paper, disposition } = c.query;
  const { summary, scopeId, label } = await runIntegrity(parseIntegrityScope(c.query), { actor: c.actor, timeZone: await reportZone() });
  const options = await getPrintOptions(locale, { copies, documentNumber: label, ...(paper ? { paper } : {}) });
  const pdf = await renderPdf(<IntegrityDocument model={{ label, checkedBy: c.actor.label, summary }} />, options);
  return pdfResponse(pdf, { fileName: `integrity-${scopeId}.pdf`, disposition });
});

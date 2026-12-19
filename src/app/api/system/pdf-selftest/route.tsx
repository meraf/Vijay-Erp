import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { getPrintOptions } from '@/modules/company/server/print-options';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { SelfTestDocument, selfTestOptions } from '@/modules/print/pdf/SelfTestDocument';
import { pdfResponse } from '@/modules/print/server/response';
import { renderPdf } from '@/modules/print/server/render';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const query = printQuerySchema.extend({ rows: z.coerce.number().int().min(1).max(200).default(60) });

/**
 * GET /api/system/pdf-selftest?locale=&copies=1|2&paper=&rows=&disposition=: the font and layout diagnostic page of the PDF
 * engine in any document language, with one or two copies. Needs `system.diagnostics`.
 */
export const GET = apiRoute({ permission: 'system.diagnostics', query }, async (c) => {
  const locale = c.query.locale ?? c.user.locale;
  const overrides = { ...selfTestOptions(locale), copies: c.query.copies ?? 1, ...(c.query.paper ? { paper: c.query.paper } : {}) };
  const options = await getPrintOptions(locale, overrides);
  const pdf = await renderPdf(<SelfTestDocument url={`${new URL(c.request.url).origin}/`} rows={c.query.rows} />, options);
  return pdfResponse(pdf, { fileName: `pdf-selftest-${locale}-${options.copies ?? 1}`, disposition: c.query.disposition === 'attachment' ? 'attachment' : 'inline' });
});

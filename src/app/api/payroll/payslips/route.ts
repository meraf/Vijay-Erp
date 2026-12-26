import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { safeFileName } from '@/modules/print/lib/filename';
import { pdfResponse } from '@/modules/print/server/response';
import { auditOutput } from '@/modules/payroll/server/export-audit';
import { renderPayslips } from '@/modules/payroll/server/payslips';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const query = printQuerySchema.extend({ runId: z.uuid(), employeeId: z.uuid().optional(), part: z.coerce.number().int().min(1).max(100).optional() });

/** GET one payslip (`employeeId`) or a part of the whole run. Every view and download is audited. */
export const GET = apiRoute(
  { permission: 'payroll.payslips', query, withTx: true, rateLimit: { limit: 60, windowSeconds: 300, per: 'user', name: 'payroll.payslips' } },
  async (c) => {
    const locale = c.query.locale ?? c.user.locale;
    const out = await renderPayslips(c.tx, { ...c.query, locale }, c.now);
    const download = c.query.disposition === 'attachment';
    const one = c.query.employeeId ? out.slips[0]! : null;
    await auditOutput(c.tx, c, download ? 'payroll.payslip.download' : 'payroll.payslip.view',
      one ? { type: 'payroll_line', id: one.lineId } : { type: 'payroll_run', id: out.run.id },
      { run: out.run.number, locale, copies: out.copies, employees: out.slips.map((s) => s.code) });
    return pdfResponse(out.pdf, { fileName: safeFileName(out.fileName), disposition: download ? 'attachment' : 'inline' });
  },
);

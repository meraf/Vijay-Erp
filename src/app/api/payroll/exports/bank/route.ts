import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { AppError } from '@/lib/api/errors';
import { contentDisposition, safeFileName } from '@/modules/print/lib/filename';
import { guardFormula } from '@/modules/reports/csv';
import { getSetting } from '@/modules/settings/server';
import type { BankTemplate } from '@/modules/payroll/lib/bank';
import { PayrollError } from '@/modules/payroll/lib/engine';
import { bankCsv } from '@/modules/payroll/lib/outputs';
import { BANK_TEMPLATES_KEY } from '@/modules/payroll/settings';
import { auditOutput } from '@/modules/payroll/server/export-audit';
import { bankData } from '@/modules/payroll/server/outputs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const query = z.object({ runId: z.uuid(), template: z.string().max(30) });

/** The bank upload file. It holds account numbers, so it needs the bank-details permission as well as export. */
export const GET = apiRoute(
  { permission: 'payroll.export', query, withTx: true, rateLimit: { limit: 20, windowSeconds: 300, per: 'user', name: 'payroll.bank' } },
  async (c) => {
    if (!c.actor.can('payroll.bank_details')) throw new AppError('forbidden', { permission: 'payroll.bank_details' }, 403);
    const templates = await getSetting<BankTemplate[]>(c.tx, BANK_TEMPLATES_KEY);
    const template = templates.find((t) => t.id === c.query.template);
    if (!template) throw new PayrollError('bank_template_not_found');
    const data = await bankData(c.tx, c.query.runId, c.user.locale);
    if (!data.rows.length) throw new PayrollError('bank_nothing');
    const csv = bankCsv(template, data.rows, guardFormula);
    // Never the account numbers: only who was in the file, who was not, and the total.
    await auditOutput(c.tx, c, 'payroll.export.bank', { type: 'payroll_run', id: data.run.id },
      { run: data.run.number, template: template.id, count: data.rows.length, total: data.total, omitted: data.omitted.map((o) => o.code) });
    return new Response(csv, { headers: {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': contentDisposition(safeFileName(`bank-${data.run.number}-${template.id}.csv`), 'attachment'),
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  },
);

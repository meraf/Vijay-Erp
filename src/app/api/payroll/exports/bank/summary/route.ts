import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { AppError } from '@/lib/api/errors';
import { getSetting } from '@/modules/settings/server';
import type { BankTemplate } from '@/modules/payroll/lib/bank';
import { BANK_TEMPLATES_KEY } from '@/modules/payroll/settings';
import { bankData } from '@/modules/payroll/server/outputs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** What the bank file would hold, shown before it is downloaded: no account numbers. */
export const GET = apiRoute({ permission: 'payroll.export', query: z.object({ runId: z.uuid() }) }, async (c) => {
  if (!c.actor.can('payroll.bank_details')) throw new AppError('forbidden', { permission: 'payroll.bank_details' }, 403);
  const data = await bankData(c.tx, c.query.runId, c.user.locale);
  const templates = await getSetting<BankTemplate[]>(c.tx, BANK_TEMPLATES_KEY);
  return { templates: templates.map((t) => ({ id: t.id, name: t.name })), count: data.rows.length, total: data.total, omitted: data.omitted };
});

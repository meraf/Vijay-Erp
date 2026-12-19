import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { loadCompany, saveCompany } from './index';

const body = z.object({ version: z.number().int().min(0), company: z.record(z.string(), z.unknown()) });

/** GET /api/company: the stored profile and its version. Needs `settings.view`. */
export const companyGetRoute = apiRoute({ permission: 'settings.view' }, async ({ tx }) => loadCompany(tx));

/** PUT /api/company { version, company }: saves the profile (images as base64, 400 KB each). Needs `settings.manage`. */
export const companySaveRoute = apiRoute({ permission: 'settings.manage', body, withTx: true, maxBodyBytes: 3_500_000 }, async (c) =>
  saveCompany(c.tx, c.body.company, c.body.version, { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId }));

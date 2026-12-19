import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { confirmStep, loadSetupStatus } from './index';

/** GET /api/setup -> { steps, doneCount, total, complete, next }, each step ticked from real data. Needs `settings.view`. */
export const setupStatusRoute = apiRoute({ permission: 'settings.view' }, async (c) => loadSetupStatus(c.tx));

/** POST /api/setup/confirm { step }: accept the defaults of localization, units, numbering or print. Needs `settings.manage`. */
export const setupConfirmRoute = apiRoute({ permission: 'settings.manage', withTx: true, body: z.object({ step: z.string().min(1).max(40) }) }, async (c) =>
  confirmStep(c.tx, c.body.step, { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId }));

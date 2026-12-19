import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { settingsEntries } from '@/generated/settings.gen';
import { loadSnapshot, resetSettings, saveSettings, SettingsError, type SettingsCtx } from './index';
import { moduleSavers } from './savers';

const saveBody = z.object({ values: z.record(z.string().min(1).max(100), z.unknown()).refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 60) });
const resetBody = z.object({ keys: z.array(z.string().min(1).max(100)).min(1).max(60) });

type C = { actor: SettingsCtx['actor']; now: Date; ip: string; mutationId: string | null };
const ctxOf = (c: C): SettingsCtx => ({ actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId });

/** GET /api/settings: stored (or default) values and versions of every registered setting. Needs `settings.view`. */
export const settingsGetRoute = apiRoute({ permission: 'settings.view' }, async ({ tx }) => loadSnapshot(tx));

/** PUT /api/settings { values }: saves the changed settings together; all or nothing. Needs `settings.manage`. */
export const settingsSaveRoute = apiRoute({ permission: 'settings.manage', body: saveBody, withTx: true }, async (c) => {
  const result = await saveSettings(c.tx, c.body.values, ctxOf(c), undefined, { savers: moduleSavers });
  return { ...result, ...(await loadSnapshot(c.tx)) };
});

/** POST /api/settings/reset { keys }: puts the defaults back (audited as a normal change). */
export const settingsResetRoute = apiRoute({ permission: 'settings.manage', body: resetBody, withTx: true }, async (c) => {
  const result = await resetSettings(c.tx, c.body.keys, ctxOf(c), settingsEntries, moduleSavers);
  return { ...result, ...(await loadSnapshot(c.tx)) };
});

export { SettingsError };

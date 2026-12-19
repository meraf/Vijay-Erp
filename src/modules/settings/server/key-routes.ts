import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { settingsEntries } from '@/generated/settings.gen';
import { findDef } from '../lib/registry';
import { loadSnapshot, saveSettings, SettingsError } from './index';
import { moduleSavers } from './savers';

const params = z.object({ key: z.string().min(1).max(100).regex(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/) });
const body = z.object({ value: z.unknown() });
const known = (key: string) => {
  const def = findDef(settingsEntries, key);
  if (!def) throw new SettingsError('unknown_key', { keys: [key] }, 404);
  return def;
};

/** GET /api/settings/[key]: one setting's value and version. Needs `settings.view`. */
export const settingKeyGetRoute = apiRoute({ permission: 'settings.view', params }, async ({ tx, params: p }) => {
  known(p.key);
  const snapshot = await loadSnapshot(tx, settingsEntries.filter((d) => d.key === p.key));
  return { key: p.key, value: snapshot.values[p.key], version: snapshot.versions[p.key] ?? 0 };
});

/** PUT /api/settings/[key] { value }: saves one setting (same validation, permissions and audit as the bulk route). */
export const settingKeyPutRoute = apiRoute({ permission: 'settings.manage', params, body, withTx: true }, async (c) => {
  known(c.params.key);
  const result = await saveSettings(c.tx, { [c.params.key]: c.body.value }, { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId }, undefined, { savers: moduleSavers });
  const snapshot = await loadSnapshot(c.tx, settingsEntries.filter((d) => d.key === c.params.key));
  return { ...result, key: c.params.key, value: snapshot.values[c.params.key], version: snapshot.versions[c.params.key] ?? 0 };
});

import { loadBatchSettings, saveBatchSettings } from '@/modules/batches/server/settings';
import { loadWeighbridgeSettings, saveWeighbridgeSettings } from '@/modules/weighbridge/server/settings';
import { BATCH_SETTING_KEYS } from '@/modules/batches/lib/settings-keys';
import { WEIGHBRIDGE_SETTING_KEYS } from '@/modules/weighbridge/lib/settings';
import type { ModuleSaver } from './index';

const toKeys = <T extends Record<string, string>>(map: T, obj: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(map).map(([name, key]) => [key, (obj as Record<string, unknown>)[name]]));
const fromKeys = <T extends Record<string, string>>(map: T, values: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(map).map(([name, key]) => [name, values[key]]));

/** Batch and weighbridge settings keep their own validation and audit rows; the screen saves through these. */
export const moduleSavers: readonly ModuleSaver[] = [
  {
    prefix: 'batches',
    load: async (tx) => toKeys(BATCH_SETTING_KEYS, await loadBatchSettings(tx)),
    save: (tx, values, ctx) => saveBatchSettings(tx, fromKeys(BATCH_SETTING_KEYS, values), ctx),
  },
  {
    prefix: 'weighbridge',
    load: async (tx) => toKeys(WEIGHBRIDGE_SETTING_KEYS, await loadWeighbridgeSettings(tx)),
    save: (tx, values, ctx) => saveWeighbridgeSettings(tx, fromKeys(WEIGHBRIDGE_SETTING_KEYS, values), ctx),
  },
];

import { getSettingsBundle } from '@/modules/settings/server';
import { shapeSnapshot, snapshotEtag, SNAPSHOT_SETTING_KEYS, type MasterSnapshot } from '../lib/snapshot';
import { listItemCategories } from './categories';
import { allItems } from './items';
import { allParties } from './parties';
import type { Executor } from './shared';
import { listUnits } from './units';

/** Everything a device caches for offline work, cut to what the caller's role may see. */
export async function buildSnapshot(tx: Executor, can: (permission: string) => boolean): Promise<{ data: MasterSnapshot; etag: string }> {
  const [items, parties, units, categories, settings] = await Promise.all([
    allItems(tx), allParties(tx), listUnits(tx), listItemCategories(tx), getSettingsBundle(tx, SNAPSHOT_SETTING_KEYS),
  ]);
  const data = shapeSnapshot({ items, parties, units, categories, settings, canManage: can('masterdata.manage') });
  return { data, etag: await snapshotEtag(data) };
}

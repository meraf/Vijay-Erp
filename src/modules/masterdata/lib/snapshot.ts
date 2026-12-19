import { canonicalJson, sha256Hex } from '@/lib/hash';
import type { CategoryRecord, ItemRecord, PartyRecord, PartySlim, UnitRecord } from './types';

export type SnapshotParty = PartySlim | Omit<PartyRecord, 'notes' | 'createdAt' | 'updatedAt'>;
export interface MasterSnapshot {
  items: Omit<ItemRecord, 'notes' | 'createdAt' | 'updatedAt'>[];
  parties: SnapshotParty[];
  units: UnitRecord[];
  categories: CategoryRecord[];
  settings: Record<string, unknown>;
}

/** Settings an offline screen needs to format and print; nothing about security, payroll or devices. */
export const SNAPSHOT_SETTING_KEYS = [
  'localization.default_locale', 'localization.time_zone', 'localization.currency_code', 'localization.currency_symbol',
  'inventory.quantity_decimals', 'print.default_copies',
] as const;

/**
 * Builds what a role may cache on a device. Notes and timestamps are left out (they would change the ETag without
 * changing what screens show); contact data of parties is only for roles that manage master data.
 */
export function shapeSnapshot(input: {
  items: readonly ItemRecord[]; parties: readonly PartyRecord[]; units: readonly UnitRecord[]; categories: readonly CategoryRecord[];
  settings: Record<string, unknown>; canManage: boolean;
}): MasterSnapshot {
  const items = input.items.map(({ notes: _n, createdAt: _c, updatedAt: _u, ...rest }) => rest);
  const parties: SnapshotParty[] = input.parties.map((p) => {
    if (!input.canManage) return { id: p.id, code: p.code, type: p.type, names: p.names, isActive: p.isActive };
    const { notes: _n, createdAt: _c, updatedAt: _u, ...rest } = p;
    return rest;
  });
  const settings = Object.fromEntries(SNAPSHOT_SETTING_KEYS.filter((k) => k in input.settings).map((k) => [k, input.settings[k]]));
  return { items, parties, units: [...input.units], categories: [...input.categories], settings };
}

/** Strong validator: identical content gives the identical tag whatever the key order or the server instance. */
export async function snapshotEtag(snapshot: MasterSnapshot): Promise<string> {
  return `"md-${(await sha256Hex(canonicalJson(snapshot))).slice(0, 32)}"`;
}

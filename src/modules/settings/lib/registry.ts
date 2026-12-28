import type { SettingDef } from '@/lib/registry-types';

/** Tab order on the screen; groups not listed here come after, alphabetically. */
export const GROUP_ORDER = ['localization', 'print', 'security', 'inventory', 'weighbridge', 'batches'] as const;

/** Module permission that must also be held to change a group, on top of `settings.manage`. */
export const GROUP_WRITE_PERMISSION: Readonly<Record<string, string>> = {
  inventory: 'inventory.settings',
  payroll: 'payroll.rules',
  sync: 'sync.manage',
  weighbridge: 'weighbridge.settings',
};

/** Keys whose module already has a validating, auditing save function; the server routes them there. */
export const MODULE_OF_KEY = (key: string): string => key.split('.')[0] ?? key;

export type SettingValues = Record<string, unknown>;

export interface SettingGroup {
  group: string;
  defs: SettingDef[];
}

export function findDef(defs: readonly SettingDef[], key: string): SettingDef | undefined {
  return defs.find((d) => d.key === key);
}

const groupRank = (group: string): number => {
  const i = (GROUP_ORDER as readonly string[]).indexOf(group);
  return i === -1 ? GROUP_ORDER.length : i;
};

/** Defs grouped for the tabs: groups in `GROUP_ORDER`, items by `order` then key. */
export function groupDefs(defs: readonly SettingDef[]): SettingGroup[] {
  const map = new Map<string, SettingDef[]>();
  for (const d of defs) map.set(d.group, [...(map.get(d.group) ?? []), d]);
  return [...map.entries()]
    .sort(([a], [b]) => groupRank(a) - groupRank(b) || a.localeCompare(b))
    .map(([group, list]) => ({ group, defs: [...list].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key)) }));
}

/** Stored value when it is valid for the def, otherwise the default (a corrupt row never breaks the screen). */
export function resolveValue(def: SettingDef, stored: unknown): unknown {
  if (stored === undefined) return def.default;
  const parsed = def.schema.safeParse(stored);
  return parsed.success ? parsed.data : def.default;
}

export function resolveAll(defs: readonly SettingDef[], stored: Readonly<SettingValues>): SettingValues {
  return Object.fromEntries(defs.map((d) => [d.key, resolveValue(d, stored[d.key])]));
}

export type ValidationIssue = { key: string; reason: 'unknown_key' | 'invalid' };

/** Checks changed values against the registry. Returns parsed values and the issues found. */
export function validateChanges(defs: readonly SettingDef[], changes: Readonly<SettingValues>): { values: SettingValues; issues: ValidationIssue[] } {
  const values: SettingValues = {};
  const issues: ValidationIssue[] = [];
  for (const [key, raw] of Object.entries(changes)) {
    const def = findDef(defs, key);
    if (!def) { issues.push({ key, reason: 'unknown_key' }); continue; }
    const parsed = def.schema.safeParse(raw);
    if (parsed.success) values[key] = parsed.data;
    else issues.push({ key, reason: 'invalid' });
  }
  return { values, issues };
}

/** Structural equality for JSON values (key order does not matter). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) if (!sameValue(ao[k], bo[k])) return false;
  return true;
}

/** Keys whose draft differs from the saved value. */
export function dirtyKeys(saved: Readonly<SettingValues>, draft: Readonly<SettingValues>): string[] {
  return Object.keys(draft).filter((k) => !sameValue(saved[k], draft[k]));
}

/** Search over translated label/description text (the caller supplies the translated strings). */
export function matchesSearch(query: string, ...texts: (string | undefined)[]): boolean {
  const q = query.trim().toLocaleLowerCase();
  return q === '' || texts.some((t) => t?.toLocaleLowerCase().includes(q));
}

/** Message key helpers: `inventory.lot_strategy` -> `settings.items.inventory_lot_strategy.label`. */
export const itemMessageBase = (key: string): string => `settings.items.${key.replace(/\./g, '_')}`;

/** The part of a def that can travel to the browser (no zod schema). */
export type SettingMeta = Omit<SettingDef, 'schema'>;
export const toMeta = (defs: readonly SettingDef[]): SettingMeta[] => defs.map(({ schema: _schema, ...meta }) => meta);

export interface SettingsSnapshot { values: SettingValues; versions: Record<string, number> }

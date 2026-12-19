import type { SettingDef } from '@/lib/registry-types';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { settingsEntries } from '@/generated/settings.gen';
import { GROUP_WRITE_PERMISSION, MODULE_OF_KEY, findDef, resolveAll, resolveValue, sameValue, validateChanges, type SettingValues, type SettingsSnapshot } from '../lib/registry';

export interface SettingScope { scope?: 'global' | 'station'; scopeId?: string }
export interface SettingsActor { userId: string | null; label: string; can?: (permission: string) => boolean }
export interface SettingsCtx { actor: SettingsActor; now?: Date; ip?: string | null; mutationId?: string | null }

/** Thrown for every settings rule failure; `code` is translated as `settings.errors.<code>`. */
export class SettingsError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'SettingsError';
  }
}

const norm = (s?: SettingScope) => ({ scope: s?.scope ?? 'global', scopeId: s?.scope === 'station' ? (s.scopeId ?? '') : '' });

interface StoredRow { key: string; value: unknown; version: number }

async function readRows(tx: Executor, keys: readonly string[], s: ReturnType<typeof norm>): Promise<StoredRow[]> {
  if (keys.length === 0) return [];
  return rows<StoredRow>(tx, sql`
    SELECT key, value, version FROM app_settings
    WHERE scope = ${s.scope} AND scope_id = ${s.scopeId} AND key IN (SELECT jsonb_array_elements_text(${jsonb(keys)}))`);
}

/** Request-level cache: callers pass one `SettingsCache` per request so repeated reads cost one query. */
export class SettingsCache {
  private readonly values = new Map<string, unknown>();
  private readonly pending = new Map<string, Promise<void>>();
  constructor(private readonly defs: readonly SettingDef[] = settingsEntries) {}

  async bundle(tx: Executor, keys: readonly string[], scope?: SettingScope): Promise<SettingValues> {
    const s = norm(scope);
    const id = (k: string) => `${s.scope}|${s.scopeId}|${k}`;
    const missing = keys.filter((k) => !this.values.has(id(k)));
    if (missing.length > 0) {
      const batch = readRows(tx, missing, s).then((found) => {
        for (const k of missing) {
          const def = findDef(this.defs, k);
          const raw = found.find((r) => r.key === k)?.value;
          this.values.set(id(k), def ? resolveValue(def, raw) : raw);
        }
      });
      for (const k of missing) this.pending.set(id(k), batch);
      await batch;
    }
    await Promise.all(keys.map((k) => this.pending.get(id(k))));
    return Object.fromEntries(keys.map((k) => [k, this.values.get(id(k))]));
  }
  invalidate(): void { this.values.clear(); this.pending.clear(); }
}

/** One setting: the stored value when valid, otherwise the registered default (undefined for an unregistered key). */
export async function getSetting<T = unknown>(tx: Executor, key: string, scope?: SettingScope, cache?: SettingsCache): Promise<T> {
  return (await getSettingsBundle(tx, [key], scope, cache))[key] as T;
}

export async function getSettingsBundle(tx: Executor, keys: readonly string[], scope?: SettingScope, cache?: SettingsCache): Promise<SettingValues> {
  return (cache ?? new SettingsCache()).bundle(tx, keys, scope);
}

/** Every registered setting with its stored (or default) value and version, for the Settings screen. */
export async function loadSnapshot(tx: Executor, defs: readonly SettingDef[] = settingsEntries): Promise<SettingsSnapshot> {
  const found = await readRows(tx, defs.map((d) => d.key), norm());
  return {
    values: resolveAll(defs, Object.fromEntries(found.map((r) => [r.key, r.value]))),
    versions: Object.fromEntries(found.map((r) => [r.key, r.version])),
  };
}

export function canWriteKey(def: SettingDef, can: (p: string) => boolean): boolean {
  if (!can('settings.manage')) return false;
  const extra = GROUP_WRITE_PERMISSION[MODULE_OF_KEY(def.key)];
  return extra === undefined || can(extra);
}

/** Validated, versioned, audited write of one setting. Use `saveSettings` to change several in one transaction. */
export async function setSetting(tx: Executor, key: string, value: unknown, ctx: SettingsCtx, scope?: SettingScope): Promise<void> {
  await saveSettings(tx, { [key]: value }, ctx, scope);
}

/** Module hooks: settings that belong to a module with its own validating, auditing save function are saved through it. */
export interface ModuleSaver {
  prefix: string;
  load(tx: Executor): Promise<SettingValues>;
  save(tx: Executor, values: SettingValues, ctx: Required<Pick<SettingsCtx, 'actor'>> & { now?: Date }): Promise<unknown>;
}

/**
 * Applies changed settings in the caller's transaction. Registered module savers run for their own prefix
 * (they audit themselves); every other key is written here with a version bump and one audit row.
 */
export async function saveSettings(
  tx: Executor, changes: Readonly<SettingValues>, ctx: SettingsCtx, scope?: SettingScope,
  deps: { defs?: readonly SettingDef[]; savers?: readonly ModuleSaver[] } = {},
): Promise<{ changed: string[] }> {
  const defs = deps.defs ?? settingsEntries;
  const savers = deps.savers ?? [];
  const can = ctx.actor.can ?? (() => false);
  const now = ctx.now ?? new Date();
  const s = norm(scope);

  const { values, issues } = validateChanges(defs, changes);
  if (issues.length > 0) throw new SettingsError(issues.some((i) => i.reason === 'unknown_key') ? 'unknown_key' : 'invalid_value', { keys: issues.map((i) => i.key) });
  for (const key of Object.keys(values)) {
    const def = findDef(defs, key)!;
    if (!canWriteKey(def, can)) throw new SettingsError('permission_denied', { key }, 403);
    if (s.scope === 'station' && def.scope !== 'station') throw new SettingsError('not_station_setting', { key });
  }

  const current = resolveAll(defs, Object.fromEntries((await readRows(tx, Object.keys(values), s)).map((r) => [r.key, r.value])));
  const changed = Object.keys(values).filter((k) => !sameValue(current[k], values[k]));
  if (changed.length === 0) return { changed };

  const handled = new Set<string>();
  for (const saver of savers) {
    const mine = changed.filter((k) => k.startsWith(`${saver.prefix}.`));
    if (mine.length === 0 || s.scope !== 'global') continue;
    const merged = { ...(await saver.load(tx)) };
    for (const k of mine) merged[k] = values[k];
    await saver.save(tx, merged, { actor: { userId: ctx.actor.userId, label: ctx.actor.label, can }, now });
    mine.forEach((k) => handled.add(k));
  }

  const own = changed.filter((k) => !handled.has(k));
  for (const key of own) {
    await tx.execute(sql`
      INSERT INTO app_settings (key, scope, scope_id, value, version, updated_by, updated_at)
      VALUES (${key}, ${s.scope}, ${s.scopeId}, ${jsonb(values[key])}, 1, ${ctx.actor.userId}::uuid, ${now.toISOString()}::timestamptz)
      ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value, version = app_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
  }
  if (own.length > 0) {
    await writeAudit(tx, {
      action: 'settings.update', entityType: 'app_settings', entityId: s.scope === 'station' ? `station:${s.scopeId}` : 'global',
      before: Object.fromEntries(own.map((k) => [k, current[k]])), after: Object.fromEntries(own.map((k) => [k, values[k]])),
      summary: { keys: own }, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
    });
  }
  return { changed };
}

/** Restores defaults by writing them (audited like any change), so a reset is visible in the trail. */
export async function resetSettings(tx: Executor, keys: readonly string[], ctx: SettingsCtx, defs: readonly SettingDef[] = settingsEntries, savers?: readonly ModuleSaver[]) {
  const changes: SettingValues = {};
  for (const k of keys) {
    const def = findDef(defs, k);
    if (!def) throw new SettingsError('unknown_key', { keys: [k] });
    changes[k] = def.default;
  }
  return saveSettings(tx, changes, ctx, undefined, { defs, savers });
}


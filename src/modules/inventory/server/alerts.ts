import { effectiveMinLevel, lowStockTransition } from '../lib/alerts';
import { cmp } from '@/lib/decimal';
import { DEFAULT_NOTIFY_ROLES } from '../lib/constants';
import type { LedgerPorts } from './ports';
import { one, sql, type Executor } from './sql';

/**
 * Called by the ledger after every posting, inside the same transaction (the balance row is already locked,
 * so two postings cannot both start a breach). One notification per role per breach: dedupe key `low_stock:<item>:<episode>:<role>`.
 */
export async function refreshLowStock(tx: Executor, itemId: string, ports: LedgerPorts, now: Date): Promise<'entered' | 'cleared' | 'unchanged'> {
  const item = await one<{ code: string; names: unknown; baseUnit: string; minStock: string | null; isActive: boolean }>(tx, sql`
    SELECT code::text AS code, names, base_unit AS "baseUnit", min_stock AS "minStock", is_active AS "isActive" FROM items WHERE id = ${itemId}::uuid`);
  if (!item?.isActive) return 'unchanged';
  const rule = await one<{ minLevel: string | null; isActive: boolean; roles: string[] }>(tx, sql`
    SELECT min_level AS "minLevel", is_active AS "isActive", notify_roles AS roles FROM stock_alert_rules WHERE item_id = ${itemId}::uuid`);
  const defaultRule = await one<{ minLevel: string | null; isActive: boolean; roles: string[] }>(tx, sql`
    SELECT min_level AS "minLevel", is_active AS "isActive", notify_roles AS roles FROM stock_alert_rules WHERE item_id IS NULL`);
  const min = effectiveMinLevel({ rule: rule ?? null, itemMin: item.minStock, defaultRule: defaultRule ?? null });
  const state = await one<{ breached: boolean; episodes: number }>(tx, sql`SELECT breached, episodes FROM stock_alert_state WHERE item_id = ${itemId}::uuid FOR UPDATE`);
  if (min === null && !state?.breached) return 'unchanged';
  const total = (await one<{ total: string }>(tx, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS total FROM stock_balances WHERE item_id = ${itemId}::uuid`))!.total;
  const move = lowStockTransition(total, min, state?.breached ?? false);
  if (move === 'none') return 'unchanged';
  if (move === 'clear') {
    await tx.execute(sql`UPDATE stock_alert_state SET breached = false WHERE item_id = ${itemId}::uuid`);
    return 'cleared';
  }
  const episode = (state?.episodes ?? 0) + 1;
  await tx.execute(sql`
    INSERT INTO stock_alert_state (item_id, breached, episodes, since) VALUES (${itemId}::uuid, true, ${episode}, ${(now).toISOString()}::timestamptz)
    ON CONFLICT (item_id) DO UPDATE SET breached = true, episodes = ${episode}, since = ${(now).toISOString()}::timestamptz`);
  const roles = rule?.roles ?? defaultRule?.roles ?? DEFAULT_NOTIFY_ROLES;
  for (const roleKey of roles) {
    await ports.notifyRole(tx, {
      roleKey, at: now, severity: cmp(total, '0') <= 0 ? 'critical' : 'warning',
      titleKey: 'inventory.alerts.lowStockTitle', bodyKey: 'inventory.alerts.lowStockBody',
      params: { itemId, code: item.code, names: item.names, onHand: total, min, unit: item.baseUnit },
      link: `/inventory/stock?item=${itemId}`, dedupeKey: `low_stock:${itemId}:${episode}:${roleKey}`,
    });
  }
  return 'entered';
}

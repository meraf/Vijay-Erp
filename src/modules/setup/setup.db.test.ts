import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveCompany } from '@/modules/company/server';
import { postStockMovement } from '@/modules/inventory/server';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { createItem, createParty } from '@/modules/masterdata/server';
import { allocateNumber } from '@/modules/numbering/server';
import { listFormats, updateFormat } from '@/modules/numbering/server/formats';
import { confirmStep, loadSetupStatus } from './server';

/** Runs only with PG_TEST_URL set (all migrations applied). Every test rolls back. */
const url = process.env.PG_TEST_URL;
const d = url ? describe : describe.skip;
let pg: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const ROLLBACK = new Error('rollback');
async function trial<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try { await orm.transaction(async (tx) => { out = await fn(tx as unknown as Executor); throw ROLLBACK; }); } catch (e) { if (e !== ROLLBACK) throw e; }
  return out as T;
}
const codeOf = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as { code?: string }).code ?? String(e); } return null; };
const admin = { userId: null, label: 'Admin', can: () => true };
const viewer = { userId: null, label: 'Viewer', can: (p: string) => p === 'settings.view' };
const ctx = { actor: admin, now: new Date('2026-12-01T08:00:00Z') };

d('numbering formats and setup status (PostgreSQL)', () => {
  beforeAll(() => { pg = postgres(url!, { max: 1 }); orm = drizzle(pg); });
  afterAll(async () => { await pg.end(); });

  it('lists the ten formats and edits one with audit; new numbers use the change', () => trial(async (tx) => {
    const before = await listFormats(tx, ctx.now);
    expect(before.map((f) => f.key)).toEqual(['stock_movement', 'weighbridge_report', 'batch', 'bundle', 'qc_inspection', 'certificate', 'employee', 'payroll_run', 'stock_count', 'stock_lot']);
    expect(before[0]).toMatchObject({ prefix: 'SM', nextNumber: 'SM-2026-000001', used: false });
    const saved = await updateFormat(tx, 'stock_movement', { prefix: 'rb', template: '{PREFIX}/{YY}{MM}/{SEQ:5}', reset: 'monthly' }, ctx);
    expect(saved).toMatchObject({ prefix: 'RB', template: '{PREFIX}/{YY}{MM}/{SEQ:5}', reset: 'monthly', nextNumber: 'RB/2612/00001' });
    expect(await allocateNumber(tx, 'stock_movement', ctx.now)).toBe('RB/2612/00001');
    expect(await allocateNumber(tx, 'stock_movement', ctx.now)).toBe('RB/2612/00002');
    expect((await listFormats(tx, ctx.now))[0]).toMatchObject({ nextNumber: 'RB/2612/00003', used: true });
    const audit = await rows<{ action: string; entity_id: string }>(tx, sql`SELECT action, entity_id FROM audit_log WHERE action = 'numbering.update'`);
    expect(audit).toEqual([{ action: 'numbering.update', entity_id: 'stock_movement' }]);
    expect(await codeOf(updateFormat(tx, 'stock_movement', { prefix: 'X', template: '{PREFIX}-{SEQ:6}', reset: 'yearly' }, ctx))).toBe('template_date_required');
    expect(await codeOf(updateFormat(tx, 'stock_movement', { prefix: 'X', template: '{SEQ:6}', reset: 'never' }, { ...ctx, actor: viewer }))).toBe('permission_denied');
    expect(await codeOf(updateFormat(tx, 'nope', { prefix: 'X', template: '{SEQ:6}', reset: 'never' }, ctx))).toBe('format_not_found');
  }));

  it('walks the setup from empty to complete using real data and a posted stock movement', () => trial(async (tx) => {
    const start = await loadSetupStatus(tx);
    expect(start.doneCount).toBe(0);
    expect(start.next).toBe('company');
    expect(start.steps.find((s) => s.id === 'units')?.detail).toMatchObject({ base: 3, custom: 0 });

    await saveCompany(tx, { legalName: { en: 'Vijay Rebar Pvt Ltd' } }, 0, ctx);
    const types = ['raw_material', 'raw_material', 'scrap', 'finished_product', 'finished_product', 'finished_product', 'finished_product', 'finished_product', 'consumable', 'consumable'] as const;
    const items = [];
    for (const [i, type] of types.entries()) items.push(await createItem(tx, { code: `SU-${i + 1}`, names: { en: `Setup item ${i + 1}` }, type, baseUnit: 'kg' }, ctx));
    for (let i = 0; i < 5; i += 1) await createParty(tx, { code: `SP-${i + 1}`, type: i < 3 ? 'supplier' : 'customer', names: { en: `Party ${i + 1}` } }, ctx);
    await updateFormat(tx, 'batch', { prefix: 'B', template: '{PREFIX}-{YY}-{SEQ:4}', reset: 'yearly' }, ctx);

    const mid = await loadSetupStatus(tx);
    const done = Object.fromEntries(mid.steps.map((s) => [s.id, s.done]));
    expect(done).toEqual({ company: true, localization: false, units: false, items: true, parties: true, numbering: true, print: false });
    expect(mid.steps.find((s) => s.id === 'items')?.detail).toEqual({ total: 10, raw: 2, finished: 5 });
    expect(mid.steps.find((s) => s.id === 'parties')?.detail).toEqual({ total: 5, suppliers: 3, customers: 2 });

    // The created item works in the existing stock service.
    const raw = items[0]!;
    const posted = await postStockMovement(tx, { kind: 'receipt', itemId: raw.id, quantity: '1250.500', sourceType: 'manual', sourceId: 'setup-test', actor: admin, now: ctx.now });
    expect(posted.movements[0]).toMatchObject({ itemId: raw.id });
    const stock = await one<{ qty: string }>(tx, sql`SELECT sum(qty_base)::text AS qty FROM stock_balances WHERE item_id = ${raw.id}`);
    expect(Number(stock?.qty)).toBe(1250.5);

    expect(await codeOf(confirmStep(tx, 'items', ctx))).toBe('step_not_confirmable');
    expect(await codeOf(confirmStep(tx, 'print', { ...ctx, actor: viewer }))).toBe('permission_denied');
    await confirmStep(tx, 'localization', ctx);
    await confirmStep(tx, 'units', ctx);
    const last = await confirmStep(tx, 'print', ctx);
    expect(last).toMatchObject({ complete: true, doneCount: 7, next: null });
    expect(last.steps.find((s) => s.id === 'units')?.by).toBe('confirmed');
    const again = await confirmStep(tx, 'print', ctx);
    expect(again.complete).toBe(true);
    const audits = await rows<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM audit_log WHERE action = 'setup.confirm'`);
    expect(audits[0]?.n).toBe('3');
  }));
});

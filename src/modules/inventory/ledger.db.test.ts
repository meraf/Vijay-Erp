import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toDb } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { findBrokenRecord, type ChainedRecord } from '@/modules/audit/lib/chain';
import { InventoryError } from './lib/types';
import { approveCount, cancelCount, createCountSession, getCountSession, recordCounts, reopenCount, startCount, submitCount } from './server/counts';
import { assertDispatchable } from './server/dispatch-guard';
import { getStockOnHand, listLots, postStockMovement, reverseMovement, type PostMovementInput } from './server/ledger';
import type { Tx } from '@/db/client';
import { countVarianceRows, currentStockRows, lotRows, lowStockRows, movementRows } from './server/report-queries';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const fails = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e instanceof InventoryError ? e.code : String(e); } return null; };
const actor = { userId: null, label: 'Test', can: (p: string) => p === 'inventory.override_weighbridge' };
const plain = { userId: null, label: 'Plain' };
let steel: string, scrap: string, sup: string, reasonOut: string, reasonIn: string;
const post = (tx: Tx, v: Partial<PostMovementInput> & Pick<PostMovementInput, 'kind' | 'quantity'>) => postStockMovement(tx, { itemId: steel, actor, ...v });
const setting = (key: string, value: unknown) => sql`INSERT INTO app_settings (key, value) VALUES (${key}, ${JSON.stringify(value)}) ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value`;
const mk = async (code: string, extra = '') => { const id = newId(); await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${id}, ${code}, ${JSON.stringify({ en: code })}::jsonb, 'raw_material', 'kg')`; return id; };
const clear = () => sql`DELETE FROM app_settings WHERE key LIKE 'inventory.%'`;
const sumMovements = async (itemId: string) => toDb((await sql`SELECT COALESCE(SUM(direction * qty_base), 0)::text AS s FROM stock_movements WHERE item_id = ${itemId}`)[0]!.s as string);
const sumLots = async (itemId: string) => toDb((await sql`SELECT COALESCE(SUM(qty_remaining), 0)::text AS s FROM stock_lots WHERE item_id = ${itemId}`)[0]!.s as string);

describe.skipIf(!url)('inventory ledger on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    sql = postgres(url!, { max: 4, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await sql.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(sql);
    steel = newId(); scrap = newId(); sup = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit, bundle_pieces, kg_per_piece) VALUES (${steel}, 'BAR-12', ${JSON.stringify({ en: 'Bar 12' })}::jsonb, 'finished_product', 'kg', 100, 10)`;
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${scrap}, 'SCR-1', ${JSON.stringify({ en: 'Scrap' })}::jsonb, 'scrap', 'kg')`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${sup}, 'S1', 'supplier', ${JSON.stringify({ en: 'Supplier' })}::jsonb)`;
    await sql`INSERT INTO roles (key, names) VALUES ('store_keeper', ${JSON.stringify({ en: 'Store keeper' })}::jsonb), ('manager', ${JSON.stringify({ en: 'Manager' })}::jsonb)`;
    reasonOut = (await sql`SELECT id FROM stock_reason_codes WHERE code = 'damage'`)[0]!.id;
    reasonIn = (await sql`SELECT id FROM stock_reason_codes WHERE code = 'found_stock'`)[0]!.id;
  });
  afterAll(async () => {
    await sql?.end();
    if (!url) return;
    const admin = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('receives in another unit, creates a lot and numbers gap-free', async () => {
    const r = await run((tx) => post(tx, { kind: 'receipt', quantity: '1', unit: 't', partyId: sup, supplierLotNo: 'S-77' }));
    expect(r.movements).toHaveLength(1);
    expect(r.movements[0]).toMatchObject({ qtyBase: '1000.000', enteredQty: '1.000', enteredUnit: 't', direction: 1, supplierLotNo: 'S-77' });
    expect(r.movements[0]!.number).toMatch(/^SM-\d{4}-000001$/);
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('1000.000');
    const lots = await listLots(steel, { tx: orm as never });
    expect(lots).toHaveLength(1);
    expect(lots[0]).toMatchObject({ qtyReceived: '1000.000', qtyRemaining: '1000.000', lotNo: expect.stringMatching(/^LOT-\d{4}-000001$/) });
  });

  it('replays a client mutation id without a second posting', async () => {
    const id = newId();
    const a = await run((tx) => post(tx, { kind: 'receipt', quantity: '5', clientMutationId: id }));
    const b = await run((tx) => post(tx, { kind: 'receipt', quantity: '5', clientMutationId: id }));
    expect(b.replayed).toBe(true);
    expect(b.movements[0]!.id).toBe(a.movements[0]!.id);
    expect(await sumMovements(steel)).toBe('1005.000');
  });

  it('issues FIFO across lots as one movement per lot and keeps lots in step', async () => {
    const before = (await listLots(steel, { tx: orm as never })).map((l) => l.id);
    const r = await run((tx) => post(tx, { kind: 'dispatch', quantity: '1002' }));
    expect(r.movements.map((m) => m.qtyBase)).toEqual(['1000.000', '2.000']);
    expect(r.movements.map((m) => m.lotId)).toEqual(before);
    expect(r.movements.every((m) => m.enteredUnit === 'kg')).toBe(true);
    const open = await listLots(steel, { tx: orm as never });
    expect(open).toHaveLength(1);
    expect(open[0]!.qtyRemaining).toBe('3.000');
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('3.000');
  });

  it('applies the negative-stock policy and rolls back when denied', async () => {
    await clear();
    expect(await fails(run((tx) => post(tx, { kind: 'dispatch', quantity: '4' })))).toBe('insufficient_stock');
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('3.000');
    await setting('inventory.negative_stock_policy', 'warn');
    const w = await run((tx) => post(tx, { kind: 'dispatch', quantity: '4' }));
    expect(w.warnings[0]).toMatchObject({ code: 'negative_stock' });
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('-1.000');
    await setting('inventory.negative_stock_policy', 'allow');
    const a = await run((tx) => post(tx, { kind: 'dispatch', quantity: '1' }));
    expect(a.warnings).toHaveLength(0);
    expect(a.movements[0]!.lotId).toBeNull();
    await clear();
    await run((tx) => post(tx, { kind: 'adjustment_in', quantity: '2', reasonCodeId: reasonIn, notes: 'back to zero' }));
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('0.000');
  });

  it('requires a reason and a note for adjustments', async () => {
    expect(await fails(run((tx) => post(tx, { kind: 'adjustment_out', quantity: '1', notes: 'x' })))).toBe('reason_required');
    expect(await fails(run((tx) => post(tx, { kind: 'adjustment_out', quantity: '1', reasonCodeId: reasonOut })))).toBe('note_required');
    expect(await fails(run((tx) => post(tx, { kind: 'adjustment_out', quantity: '1', reasonCodeId: reasonIn, notes: 'wrong reason kind' })))).toBe('reason_required');
  });

  it('forbids changing or deleting the ledger', async () => {
    await expect(sql`UPDATE stock_movements SET notes = 'x'`).rejects.toThrow(/append-only/);
    await expect(sql`DELETE FROM stock_movements`).rejects.toThrow(/append-only/);
  });

  it('blocks manual scrap receipts unless an authorised user gives a reason, and audits the override', async () => {
    const base = { itemId: scrap, kind: 'receipt' as const, quantity: '500' };
    expect(await fails(run((tx) => postStockMovement(tx, { ...base, actor })))).toBe('scrap_requires_weighbridge');
    expect(await fails(run((tx) => postStockMovement(tx, { ...base, actor: plain, weighbridgeOverrideReason: 'scale broken' })))).toBe('permission_denied');
    await run((tx) => postStockMovement(tx, { ...base, actor, weighbridgeOverrideReason: 'scale broken' }));
    const fromWeighbridge = await run((tx) => postStockMovement(tx, { ...base, actor: plain, sourceType: 'weighbridge_transaction', sourceId: 'wb-1' }));
    expect(fromWeighbridge.movements[0]!.sourceType).toBe('weighbridge_transaction');
    const audit = await sql`SELECT reason FROM audit_log WHERE action = 'inventory.scrap_receipt_override'`;
    expect(audit.map((r) => r.reason)).toEqual(['scale broken']);
    await setting('inventory.scrap_requires_weighbridge', false);
    await run((tx) => postStockMovement(tx, { ...base, actor: plain }));
    await clear();
  });

  it('reverses movements, restoring lots, and refuses unsafe or repeated reversals', async () => {
    const steel = await mk('REV-1');
    const post = (tx: Tx, v: Partial<PostMovementInput> & Pick<PostMovementInput, 'kind' | 'quantity'>) => postStockMovement(tx, { itemId: steel, actor, ...v });
    const r = await run((tx) => post(tx, { kind: 'receipt', quantity: '100' }));
    const lotId = r.movements[0]!.lotId!;
    const d = await run((tx) => post(tx, { kind: 'dispatch', quantity: '30' }));
    expect(await fails(run((tx) => reverseMovement(tx, r.movements[0]!.id, 'entered twice', { actor })))).toBe('lot_partly_used');
    const rev = await run((tx) => reverseMovement(tx, d.movements[0]!.id, 'wrong truck', { actor }));
    expect(rev).toMatchObject({ kind: 'reversal', direction: 1, qtyBase: '30.000', reversalOf: d.movements[0]!.id, lotId, notes: 'wrong truck' });
    expect(await fails(run((tx) => reverseMovement(tx, d.movements[0]!.id, 'again', { actor })))).toBe('already_reversed');
    expect(await fails(run((tx) => reverseMovement(tx, rev.id, 'undo', { actor })))).toBe('cannot_reverse_reversal');
    expect(await fails(run((tx) => reverseMovement(tx, r.movements[0]!.id, '  ', { actor })))).toBe('reversal_reason_required');
    await run((tx) => reverseMovement(tx, r.movements[0]!.id, 'entered twice', { actor }));
    expect((await listLots(steel, { onlyOpen: false, tx: orm as never })).find((l) => l.id === lotId)).toMatchObject({ qtyRemaining: '0.000', closed: true });
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe(await sumMovements(steel));
  });

  it('assertDispatchable lists every shortage', async () => {
    const steel = await mk('DSP-1');
    const post = (tx: Tx, v: Partial<PostMovementInput> & Pick<PostMovementInput, 'kind' | 'quantity'>) => postStockMovement(tx, { itemId: steel, actor, ...v });
    await run((tx) => post(tx, { kind: 'receipt', quantity: '10' }));
    await run((tx) => assertDispatchable(tx, [{ itemId: steel, quantity: '10' }]));
    const err = await run((tx) => assertDispatchable(tx, [{ itemId: steel, quantity: '6' }, { itemId: steel, quantity: '6' }, { itemId: scrap, quantity: '5', unit: 't' }])).catch((e) => e as InventoryError);
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe('dispatch_blocked');
    const v = (err as InventoryError).params.violations as { itemId: string; params: Record<string, string> }[];
    expect(v.map((x) => x.itemId)).toEqual([steel, scrap]);
    expect(v[0]!.params).toMatchObject({ available: '10.000', requested: '12.000', unit: 'kg' });
    await run((tx) => post(tx, { kind: 'dispatch', quantity: '10' }));
  });

  it('runs a count: freeze, count, review, recount, approve, and posts the differences', async () => {
    const steel = await mk('CNT-1');
    const post = (tx: Tx, v: Partial<PostMovementInput> & Pick<PostMovementInput, 'kind' | 'quantity'>) => postStockMovement(tx, { itemId: steel, actor, ...v });
    await run((tx) => post(tx, { kind: 'receipt', quantity: '50' }));
    const ctx = { actor };
    const s = await run((tx) => createCountSession(tx, { itemIds: [steel] }, ctx));
    expect(s).toMatchObject({ status: 'draft', scope: 'items' });
    expect(await fails(run((tx) => submitCount(tx, s.id, ctx)))).toBe('count_invalid_state');
    await run((tx) => startCount(tx, s.id, ctx));
    const line = (await getCountSession(orm as never, s.id))!.lines[0]!;
    expect(line.snapshotQty).toBe('50.000');
    await run((tx) => post(tx, { kind: 'dispatch', quantity: '5' }));
    expect(await fails(run((tx) => submitCount(tx, s.id, ctx)))).toBe('count_incomplete');
    await run((tx) => recordCounts(tx, s.id, [{ lineId: line.id, countedQty: '47' }], ctx));
    await run((tx) => submitCount(tx, s.id, ctx));
    await run((tx) => reopenCount(tx, s.id, ctx));
    await run((tx) => recordCounts(tx, s.id, [{ lineId: line.id, countedQty: '48.5' }], ctx));
    await run((tx) => submitCount(tx, s.id, ctx));
    const done = await run((tx) => approveCount(tx, s.id, ctx));
    expect(done.movements).toHaveLength(1);
    expect(done.movements[0]).toMatchObject({ kind: 'count_adjustment', direction: -1, qtyBase: '1.500', sourceType: 'stock_count', sourceId: s.id });
    expect(done.drift[0]).toMatchObject({ snapshot: '50.000', current: '45.000', drift: '-5.000' });
    expect(await getStockOnHand(steel, { tx: orm as never })).toBe('43.500');
    expect(await fails(run((tx) => approveCount(tx, s.id, ctx)))).toBe('count_invalid_state');
    const c = await run((tx) => createCountSession(tx, {}, ctx));
    expect(c.scope).toBe('all');
    expect(await run((tx) => cancelCount(tx, c.id, 'not needed', ctx))).toMatchObject({ status: 'cancelled' });
    expect(await fails(run((tx) => cancelCount(tx, c.id, 'again', ctx)))).toBe('count_invalid_state');
  });

  it('raises one low-stock notification per breach and again after recovery', async () => {
    const item = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit, min_stock) VALUES (${item}, 'LOW-1', ${JSON.stringify({ en: 'Low' })}::jsonb, 'raw_material', 'kg', 100)`;
    const p = (kind: 'receipt' | 'dispatch', quantity: string) => run((tx) => postStockMovement(tx, { itemId: item, kind, quantity, actor }));
    await p('receipt', '150');
    await p('dispatch', '40');
    expect(await sql`SELECT 1 FROM notifications WHERE dedupe_key LIKE ${`low_stock:${item}:%`}`).toHaveLength(0);
    await p('dispatch', '20');
    await p('dispatch', '10');
    const first = await sql`SELECT role_key, severity, params FROM notifications WHERE dedupe_key LIKE ${`low_stock:${item}:%`} ORDER BY role_key`;
    expect(first.map((n) => n.role_key)).toEqual(['manager', 'store_keeper']);
    expect(first[0]!.params).toMatchObject({ code: 'LOW-1', onHand: '90.000', min: '100.000' });
    await p('receipt', '200');
    await p('dispatch', '190');
    expect(await sql`SELECT 1 FROM notifications WHERE dedupe_key LIKE ${`low_stock:${item}:%`}`).toHaveLength(4);
  });

  it('keeps balances equal to the sum of movements and lots equal to balances over a long mixed sequence', async () => {
    const item = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${item}, 'SEQ-1', ${JSON.stringify({ en: 'Seq' })}::jsonb, 'raw_material', 'kg')`;
    let seed = 12345;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const moves: string[] = [];
    for (let i = 0; i < 80; i++) {
      const roll = rnd(10);
      const q = String(1 + rnd(200)) + '.' + String(rnd(1000)).padStart(3, '0');
      try {
        if (roll < 4) moves.push((await run((tx) => postStockMovement(tx, { itemId: item, kind: 'receipt', quantity: q, actor }))).movements[0]!.id);
        else if (roll < 8) moves.push(...(await run((tx) => postStockMovement(tx, { itemId: item, kind: roll === 4 ? 'issue_production' : 'dispatch', quantity: q, actor }))).movements.map((m) => m.id));
        else if (moves.length) await run((tx) => reverseMovement(tx, moves[rnd(moves.length)]!, 'random test', { actor }));
      } catch (e) {
        expect(['insufficient_stock', 'already_reversed', 'cannot_reverse_reversal', 'lot_partly_used']).toContain((e as InventoryError).code);
      }
      const bal = await getStockOnHand(item, { tx: orm as never });
      expect(bal).toBe(await sumMovements(item));
      expect(bal).toBe(await sumLots(item));
      expect(Number(bal)).toBeGreaterThanOrEqual(0);
    }
  });

  it('writes an unbroken audit chain', async () => {
    const rows = await sql`SELECT id, at, actor_user_id AS "actorUserId", actor_label AS "actorLabel", action, entity_type AS "entityType", entity_id AS "entityId", summary, before, after, reason, ip, client_mutation_id AS "clientMutationId", prev_hash AS "prevHash", row_hash AS "rowHash" FROM audit_log ORDER BY seq`;
    expect(rows.length).toBeGreaterThan(10);
    // drizzle makes the shared client return timestamps as text; the hash is over the instant.
    const chained = rows.map((r) => ({ ...r, at: new Date(String(r.at).replace(' ', 'T').replace(/\+00$/, 'Z')) }));
    expect(await findBrokenRecord(chained as unknown as ChainedRecord[])).toBeNull();
  });

  it('keeps concurrent postings correct', async () => {
    const item = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${item}, 'CON-1', ${JSON.stringify({ en: 'Con' })}::jsonb, 'raw_material', 'kg')`;
    await run((tx) => postStockMovement(tx, { itemId: item, kind: 'receipt', quantity: '100', actor }));
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => run((tx) => postStockMovement(tx, { itemId: item, kind: 'dispatch', quantity: '30', actor }))));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(await getStockOnHand(item, { tx: orm as never })).toBe('10.000');
    expect(await sumLots(item)).toBe('10.000');
  });

  it('feeds the reports with translated, correctly signed rows', async () => {
    const ctx = { locale: 'hi' as const, timeZone: 'Africa/Addis_Ababa', userId: null };
    const collect = async <T,>(g: AsyncIterable<T>) => { const out: T[] = []; for await (const r of g) out.push(r); return out; };
    const e = orm as never;
    const stock = await collect(currentStockRows(e, { search: 'CON-1' }, ctx));
    expect(stock).toEqual([expect.objectContaining({ code: 'CON-1', onHand: '10.000', unit: 'kg', status: 'स्टॉक में' })]);
    const low = await collect(lowStockRows(e, { search: 'LOW-1' }, ctx));
    expect(low).toEqual([expect.objectContaining({ onHand: '90.000', minStock: '100.000', shortfall: '10.000' })]);
    expect(await collect(currentStockRows(e, { lowOnly: true, search: 'CON-1' }, ctx))).toHaveLength(0);
    const lowId = (await sql`SELECT id FROM items WHERE code = 'LOW-1'`)[0]!.id as string;
    const moves = await collect(movementRows(e, { itemId: lowId, from: '2026-01-01', to: '2099-12-31' }, ctx));
    expect(moves.map((m) => m.quantity)).toEqual(['150.000', '-40.000', '-20.000', '-10.000', '200.000', '-80.000', '-110.000']);
    expect(moves[0]).toMatchObject({ kind: 'माल की प्राप्ति', user: null });
    expect(await collect(movementRows(e, { itemId: lowId, to: '2020-01-01' }, ctx))).toHaveLength(0);
    expect(await collect(movementRows(e, { itemId: lowId, kind: 'receipt' }, ctx))).toHaveLength(2);
    const lots = await collect(lotRows(e, { itemId: steel, onlyOpen: false }, ctx));
    expect(lots.length).toBeGreaterThan(2);
    const different = await collect(countVarianceRows(e, { onlyDifferences: true }, ctx));
    expect(different).toEqual([expect.objectContaining({ snapshot: '50.000', counted: '48.500', variance: '-1.500' })]);
  });
});

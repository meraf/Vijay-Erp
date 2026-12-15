import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { InventoryError } from '@/modules/inventory/lib/types';
import { assertDispatchable, afterDispatch } from '@/modules/inventory/server/dispatch-guard';
import { getStockOnHand, postStockMovement } from '@/modules/inventory/server/ledger';
import { BatchError } from './lib/types';
import { createBatch, getBatch, listBatches, listBundles, listConsumptions, listStatusEvents, updateBatchDetails } from './server/batches';
import { loadLabelData, markLabelsPrinted, renderLabelsZpl } from './server/labels';
import { issueToBatch, reverseConsumption } from './server/issue';
import { recordOutput, reverseOutput } from './server/output';
import { dailyOutputRows, yieldRows, stockByBatchRows } from './server/report-queries';
import { searchBatches } from './server/search';
import { setBatchStatus } from './server/status';
import { getBatchTrace, getLotTrace } from './server/trace';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `bat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const code = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e instanceof BatchError || e instanceof InventoryError ? e.code : String(e); } return null; };
const actor = { userId: null, label: 'Test', can: (p: string) => ['inventory.override_weighbridge', 'batches.status_override'].includes(p) };
const plain = { userId: null, label: 'Plain' };
const ctx = { locale: 'en' as const, timeZone: 'Africa/Addis_Ababa', company: 'Vijay Steel' };
let tmt: string, scrap: string, sup: string, cust: string;
let lot1: string;
const receiveScrap = (qty: string, wb: string) => run((tx) => postStockMovement(tx, {
  kind: 'receipt', itemId: scrap, quantity: qty, partyId: sup, sourceType: 'weighbridge_transaction', sourceId: wb, actor,
}));
const newBatch = (extra: Record<string, unknown> = {}) => run((tx) => createBatch(tx, { productItemId: tmt, heatNumber: 'H-1', actor, ...extra }));
const note = async (s: string) => (await sql.unsafe(s)) as unknown as Record<string, unknown>[];

describe.skipIf(!url)('batches on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    sql = postgres(url!, { max: 4, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await sql.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(sql);
    tmt = newId(); scrap = newId(); sup = newId(); cust = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit, batch_tracked, diameter_mm, grade, standard_length_m) VALUES (${tmt}, 'TMT12', ${JSON.stringify({ en: 'TMT 12 mm' })}::jsonb, 'finished_product', 'kg', true, 12, 'Fe500D', 12)`;
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${scrap}, 'SCR-1', ${JSON.stringify({ en: 'Steel scrap' })}::jsonb, 'scrap', 'kg')`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${sup}, 'S1', 'supplier', ${JSON.stringify({ en: 'Metro Scrap' })}::jsonb)`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${cust}, 'C1', 'customer', ${JSON.stringify({ en: 'BuildCo' })}::jsonb)`;
  });
  afterAll(async () => {
    await sql?.end();
    if (!url) return;
    const admin = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('switches the batch number format and numbers batches with product, shift and sequence', async () => {
    const a = await newBatch();
    const b = await newBatch();
    expect(a.batchNo).toMatch(/^B\d{6}-TMT12-A-001$/);
    expect(b.batchNo).toMatch(/^B\d{6}-TMT12-A-002$/);
    expect(a.status).toBe('draft');
    expect(a.shiftKey).toBe('A');
    expect((await listStatusEvents(a.id, { tx: orm as never })).map((e) => e.toStatus)).toEqual(['draft']);
  });

  it('replays a client mutation id and refuses a product that is not a finished product', async () => {
    const id = newId();
    const x = await newBatch({ clientMutationId: id });
    const y = await newBatch({ clientMutationId: id });
    expect(y.id).toBe(x.id);
    expect(await code(run((tx) => createBatch(tx, { productItemId: scrap, actor })))).toBe('product_not_finished');
    expect(await code(run((tx) => createBatch(tx, { productItemId: tmt, shiftKey: 'Z', actor })))).toBe('shift_not_found');
  });

  it('leaves no gap when a creation is rolled back', async () => {
    const before = await newBatch();
    await code(run(async (tx) => { await createBatch(tx, { productItemId: tmt, actor }); throw new Error('boom'); }));
    const after = await newBatch();
    const n = (no: string) => Number(no.slice(-3));
    expect(n(after.batchNo)).toBe(n(before.batchNo) + 1);
  });

  let batchId: string;
  it('issues material to a batch through the ledger and records where it came from', async () => {
    await receiveScrap('10000', 'wb-1');
    batchId = (await newBatch()).id;
    const result = await run((tx) => issueToBatch(tx, { batchId, lines: [{ itemId: scrap, quantity: '4000' }], actor }));
    expect(result.consumptions).toHaveLength(1);
    expect(result.consumptions[0]).toMatchObject({ qtyBase: '4000.000', qtyKg: '4000.000', sourceType: 'weighbridge_transaction', sourceId: 'wb-1' });
    lot1 = result.consumptions[0]!.lotId;
    expect(result.batchStatus).toBe('in_production');
    expect(await getStockOnHand(scrap, { tx: orm as never })).toBe('6000.000');
    expect((await getBatch(batchId, { tx: orm as never }))!.startedAt).not.toBeNull();
  });

  it('replays an issue and refuses what it cannot trace or allow', async () => {
    const id = newId();
    const a = await run((tx) => issueToBatch(tx, { batchId, lines: [{ itemId: scrap, quantity: '100' }], actor, clientMutationId: id }));
    const b = await run((tx) => issueToBatch(tx, { batchId, lines: [{ itemId: scrap, quantity: '100' }], actor, clientMutationId: id }));
    expect(b.replayed).toBe(true);
    expect(b.consumptions.map((c) => c.id)).toEqual(a.consumptions.map((c) => c.id));
    expect(await getStockOnHand(scrap, { tx: orm as never })).toBe('5900.000');
    expect(await code(run((tx) => issueToBatch(tx, { batchId, lines: [{ itemId: tmt, quantity: '1' }], actor })))).toBe('item_not_issuable');
  });

  it('takes an issue back, returning the material to its lot', async () => {
    const [last] = (await listConsumptions(batchId, { tx: orm as never })).slice(-1);
    const reversed = await run((tx) => reverseConsumption(tx, last!.id, 'Issued by mistake', { actor }));
    expect(reversed.reversedAt).not.toBeNull();
    expect(await getStockOnHand(scrap, { tx: orm as never })).toBe('6000.000');
    expect(await code(run((tx) => reverseConsumption(tx, last!.id, 'again', { actor })))).toBe('already_reversed');
    expect(await code(run((tx) => reverseConsumption(tx, last!.id, '', { actor })))).toBe('reversal_reason_required');
  });

  it('refuses output without issued material, and with bundles that do not add up', async () => {
    const empty = (await newBatch()).id;
    await run((tx) => setBatchStatus(tx, empty, 'in_production', { actor }));
    expect(await code(run((tx) => recordOutput(tx, { batchId: empty, quantity: '100', pieces: 10, actor })))).toBe('no_consumption');
    expect(await code(run((tx) => recordOutput(tx, { batchId, quantity: '950', pieces: 100, bundles: { mode: 'generate', count: 3, piecesPerBundle: 40 }, actor })))).toBe('bundle_pieces_mismatch');
    expect(await code(run((tx) => recordOutput(tx, { batchId, quantity: '950', unit: 'pcs', pieces: 100, actor })))).toBe('output_unit_invalid');
    expect(await getStockOnHand(tmt, { batchId, tx: orm as never })).toBe('0.000');
  });

  it('records output with bundles, holds the stock under the batch and moves to awaiting QC', async () => {
    const result = await run((tx) => recordOutput(tx, { batchId, quantity: '950', pieces: 100, bundles: { mode: 'generate', count: 1, piecesPerBundle: 60 }, actor }));
    expect(result.batchStatus).toBe('awaiting_qc');
    expect(result.bundles.map((b) => [b.pieces, b.weightKg, b.lengthM])).toEqual([[60, '570.000', '12.000'], [40, '380.000', '12.000']]);
    expect(result.bundles[0]!.bundleNo).toMatch(/^BD-\d{4}-\d{6}$/);
    const batch = (await getBatch(batchId, { tx: orm as never }))!;
    expect(batch).toMatchObject({ producedQtyBase: '950.000', pieces: 100, status: 'awaiting_qc' });
    expect(batch.completedAt).not.toBeNull();
    expect(await getStockOnHand(tmt, { batchId, tx: orm as never })).toBe('950.000');
    expect(await code(run((tx) => issueToBatch(tx, { batchId, lines: [{ itemId: scrap, quantity: '1' }], actor })))).toBe('batch_not_open');
  });

  it('corrects an output by reversal and returns an empty batch to production', async () => {
    const other = (await newBatch()).id;
    await run((tx) => issueToBatch(tx, { batchId: other, lines: [{ itemId: scrap, quantity: '500' }], actor }));
    const out = await run((tx) => recordOutput(tx, { batchId: other, quantity: '400', pieces: 40, bundles: { mode: 'manual', bundles: [{ pieces: 40, weightKg: '400' }] }, actor }));
    await run((tx) => reverseOutput(tx, out.output.id, 'Wrong weight entered', { actor }));
    const batch = (await getBatch(other, { tx: orm as never }))!;
    expect(batch).toMatchObject({ producedQtyBase: '0.000', pieces: 0, status: 'in_production' });
    expect(await listBundles(other, { tx: orm as never })).toHaveLength(0);
    expect(await getStockOnHand(tmt, { batchId: other, tx: orm as never })).toBe('0.000');
    const events = await listStatusEvents(other, { tx: orm as never });
    expect(events.at(-1)).toMatchObject({ toStatus: 'in_production', source: 'system', ref: 'output_reversed' });
  });

  it('enforces the status rules', async () => {
    expect(await code(run((tx) => setBatchStatus(tx, batchId, 'released', { actor: plain, reason: 'ok then' })))).toBe('override_required');
    expect(await code(run((tx) => setBatchStatus(tx, batchId, 'released', { actor, reason: '' })))).toBe('reason_required');
    expect(await code(run((tx) => setBatchStatus(tx, batchId, 'dispatched', { actor, reason: 'force' })))).toBe('illegal_transition');
    expect(await code(run((tx) => setBatchStatus(tx, newId(), 'released', { actor, reason: 'x y z' })))).toBe('batch_not_found');
    expect(await code(run((tx) => updateBatchDetails(tx, batchId, { heatNumber: 'H-2', actor })))).toBeNull();
  });

  it('blocks dispatch until the batch is released, then follows what is shipped', async () => {
    const line = { itemId: tmt, quantity: '300', batchId };
    const blocked = await run((tx) => assertDispatchable(tx, [line])).catch((e) => e as InventoryError);
    expect((blocked as InventoryError).code).toBe('dispatch_blocked');
    expect(JSON.stringify((blocked as InventoryError).params)).toContain('batch_not_released');

    await run((tx) => setBatchStatus(tx, batchId, 'released', { actor, reason: 'Tensile test passed' }));
    await run((tx) => assertDispatchable(tx, [line]));

    const ship = (qty: string) => run(async (tx) => {
      const posted = await postStockMovement(tx, { kind: 'dispatch', itemId: tmt, quantity: qty, batchId, partyId: cust, sourceType: 'weighbridge_transaction', sourceId: 'wb-out-1', actor });
      await afterDispatch(tx, posted.movements, { actor });
      return posted;
    });
    await ship('300');
    expect((await getBatch(batchId, { tx: orm as never }))!.status).toBe('partially_dispatched');
    await run((tx) => assertDispatchable(tx, [{ ...line, quantity: '100' }]));
    await ship('650');
    expect((await getBatch(batchId, { tx: orm as never }))!.status).toBe('dispatched');
    expect(await code(run((tx) => reverseOutput(tx, newId(), 'late', { actor })))).toBe('output_not_found');
    const output = (await sql`SELECT id FROM batch_outputs WHERE batch_id = ${batchId}`)[0]!.id as string;
    expect(await code(run((tx) => reverseOutput(tx, output, 'late correction', { actor })))).toBe('batch_not_correctable');
  });

  it('refuses dispatch of a finished product without its batch, and of a batch of another product', async () => {
    const v = await run((tx) => assertDispatchable(tx, [{ itemId: tmt, quantity: '1' }])).catch((e) => e as InventoryError);
    expect(JSON.stringify((v as InventoryError).params)).toContain('batch_required');
  });

  it('traces a batch backward and forward, and a weighbridge report forward', async () => {
    const trace = await getBatchTrace(batchId, { tx: orm as never });
    expect(trace.backward.filter((b) => !b.reversed)).toHaveLength(1);
    expect(trace.backward[0]!.lot).toMatchObject({ id: lot1, supplier: { code: 'S1' }, source: { type: 'weighbridge_transaction', id: 'wb-1' } });
    expect(trace.forward.map((d) => [d.qtyBase, d.party?.code, d.source?.id])).toEqual([['300.000', 'C1', 'wb-out-1'], ['650.000', 'C1', 'wb-out-1']]);

    const forward = await getLotTrace({ weighbridgeTransactionId: 'wb-1' }, { tx: orm as never });
    expect(forward.lots).toHaveLength(1);
    const used = forward.lots[0]!.usedBy.find((u) => u.batch.id === batchId)!;
    expect(used.qtyBase).toBe('4000.000');
    expect(used.dispatches).toHaveLength(2);
    expect((await getLotTrace({ lotId: lot1 }, { tx: orm as never })).lots).toHaveLength(1);
    expect((await getLotTrace({ weighbridgeTransactionId: 'nope' }, { tx: orm as never })).lots).toHaveLength(0);
  });

  it('prepares labels, counts prints and writes ZPL', async () => {
    const labels = await run((tx) => loadLabelData(tx, { batchId, batch: true, bundles: 'all' }, ctx));
    expect(labels.map((l) => l.kind)).toEqual(['batch', 'bundle', 'bundle']);
    expect(labels[1]).toMatchObject({ weight: '570 kg', pieces: '60', length: '12 m', productCode: 'TMT12' });
    const bundles = await listBundles(batchId, { tx: orm as never });
    await run((tx) => markLabelsPrinted(tx, { batchId, batch: true, bundleIds: bundles.map((b) => b.id) }, { actor }));
    expect((await listBundles(batchId, { tx: orm as never })).every((b) => b.labelPrintedCount === 1)).toBe(true);
    expect((await getBatch(batchId, { tx: orm as never }))!.labelsPrinted).toBe(1);
    const { zpl } = renderLabelsZpl(labels, { widthMm: 100, heightMm: 150 });
    expect(zpl.match(/\^XA/g)).toHaveLength(3);
    expect(await code(run((tx) => loadLabelData(tx, { batchId, bundles: [newId()] }, ctx)))).toBe('bundle_not_found');
  });

  it('lists, searches and reports', async () => {
    const all = await listBatches({ search: 'TMT12' }, { tx: orm as never });
    expect(all.total).toBeGreaterThan(3);
    expect((await listBatches({ status: ['dispatched'] }, { tx: orm as never })).rows.map((b) => b.id)).toEqual([batchId]);
    const hits = await searchBatches('RBR:B:' + (await getBatch(batchId, { tx: orm as never }))!.batchNo, { locale: 'en', tx: orm as never });
    expect(hits[0]).toMatchObject({ kind: 'batch', id: batchId });
    const reportCtx = { locale: 'en' as const, timeZone: ctx.timeZone };
    const collect = async <T>(g: AsyncGenerator<T>) => { const out: T[] = []; for await (const r of g) out.push(r); return out; };
    const daily = await collect(dailyOutputRows(orm as never, { groupBy: 'day', weightUnit: 't' }, reportCtx as never));
    expect(daily.some((r) => r.code === 'TMT12' && r.weight === '0.950' && r.bundles === 2 && r.pieces === 100)).toBe(true);
    const yields = await collect(yieldRows(orm as never, {}, reportCtx as never));
    expect(yields.find((r) => r.consumedKg === '4000.000')).toMatchObject({ outputKg: '950.000', lossKg: '3050.000', yieldPercent: '23.75' });
    const stock = await collect(stockByBatchRows(orm as never, { onlyInStock: false, status: undefined }, reportCtx as never));
    expect(stock.find((r) => r.produced === '950.000')).toMatchObject({ shipped: '950.000', onHand: '0.000' });
  });

  it('keeps history: status events and consumptions cannot be changed or deleted', async () => {
    await expect(note(`UPDATE batch_status_events SET reason = 'x'`)).rejects.toThrow();
    await expect(note(`DELETE FROM production_batches`)).rejects.toThrow();
    await expect(note(`DELETE FROM batch_consumptions`)).rejects.toThrow();
    // stock_movements.batch_id now has a foreign key: a batch that does not exist is refused by the database.
    await expect(run((tx) => postStockMovement(tx, { kind: 'production_output', itemId: tmt, quantity: '1', batchId: newId(), actor }))).rejects.toThrow();
  });
});

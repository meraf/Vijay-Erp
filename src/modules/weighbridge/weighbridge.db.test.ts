import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import JSZip from 'jszip';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { InventoryError } from '@/modules/inventory/lib/types';
import { getStockOnHand, listLots, postStockMovement } from '@/modules/inventory/server/ledger';
import { createBatch, getBatch } from '@/modules/batches/server/batches';
import { issueToBatch } from '@/modules/batches/server/issue';
import { recordOutput } from '@/modules/batches/server/output';
import { setBatchStatus } from '@/modules/batches/server/status';
import { WeighbridgeError, type Slot } from './lib/constants';
import {
  cancelTransaction, closeTransaction, getReportData, getTodaySummary, getTransaction, listOnSite, listTransactions, listVehicles, loadWeighbridgeSettings, matchOnSite,
  openTransaction, overrideFlags, recordPass, countDrivers, saveDriver, saveVehicle, saveWeighbridgeSettings, searchWeighbridge, updateDetails, verifyPass, listDrivers,
} from './server';
import { bulkReports } from './server/bulk';
import { historyOptions, listHistory } from './server/history';
import { exceptionRows, rateRows, recordRows, statementRows, summaryRows } from './server/report-queries';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `wb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const code = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e instanceof WeighbridgeError || e instanceof InventoryError ? e.code : String(e); } return null; };

const ALL = ['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.cancel', 'weighbridge.override', 'weighbridge.manual_weight', 'weighbridge.settings', 'inventory.override_weighbridge', 'batches.status_override'];
let userId: string, station: string, scrap: string, tmt: string, supplier: string, customer: string;
let actor: { userId: string; label: string; can: (p: string) => boolean };
let operator: typeof actor;
const note = async (s: string) => (await sql.unsafe(s)) as unknown as Record<string, unknown>[];

async function evidence(slot: Slot, kind: 'plate' | 'weight' | 'text', text: string) {
  const id = newId();
  await sql`INSERT INTO evidence_images (id, storage_key, sha256, size, mime, width, height, captured_at, station_id, slot) VALUES (${id}, ${`k/${id}.jpg`}, ${'a'.repeat(64)}, 1000, 'image/jpeg', 640, 480, now(), ${station}, ${slot})`;
  const reading = newId();
  await sql`INSERT INTO ocr_readings (id, evidence_id, kind, raw_text, normalized_value, confidence, engine, engine_version) VALUES (${reading}, ${id}, ${kind}, ${text}, ${text}, 0.9, 'test', '1')`;
  return { evidenceId: id, reading };
}
/** Four pictures with their readings, as the console sends them after one tap on Capture. */
async function shots(plate: string, kg: string, rear = plate) {
  const front = await evidence('front', 'plate', plate);
  const back = await evidence('rear', 'plate', rear);
  const mid = await evidence('middle', 'text', 'x');
  const scale = await evidence('fourth', 'weight', kg);
  return {
    scaleReadingId: scale.reading,
    images: [
      { slot: 'front', evidenceId: front.evidenceId, plateReadingId: front.reading },
      { slot: 'rear', evidenceId: back.evidenceId, plateReadingId: back.reading },
      { slot: 'middle', evidenceId: mid.evidenceId, textReadingId: mid.reading },
      { slot: 'fourth', evidenceId: scale.evidenceId, weightReadingId: scale.reading },
    ],
  };
}
const open = (type: 'buy' | 'sell', partyId: string, itemId: string, extra: Record<string, unknown> = {}) =>
  run((tx) => openTransaction(tx, { type, partyId, itemId, stationId: station, ...extra }, { actor })).then((r) => r.transaction);
async function pass(transactionId: string, kind: 'arrival' | 'departure', plate: string, kg: string, extra: Record<string, unknown> = {}, who = actor) {
  const s = await shots(plate, kg);
  return run((tx) => recordPass(tx, { transactionId, kind, weightKg: kg, weightSource: 'ocr', plateFront: plate, plateRear: plate, ...s, ...extra }, { actor: who }));
}
/** A whole visit up to the point where it can be closed. */
async function visit(type: 'buy' | 'sell', party: string, item: string, plate: string, arrivalKg: string, departureKg: string) {
  const t = await open(type, party, item);
  await pass(t.id, 'arrival', plate, arrivalKg);
  await pass(t.id, 'departure', plate, departureKg);
  return t;
}
const setSettings = async (patch: Record<string, unknown>) => {
  const current = await loadWeighbridgeSettings(orm as never);
  return run((tx) => saveWeighbridgeSettings(tx, { ...current, ...patch }, { actor }));
};
const close = (transactionId: string, extra: Record<string, unknown> = {}) => run((tx) => closeTransaction(tx, { transactionId, ...extra }, { actor }));

describe.skipIf(!url)('weighbridge on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    sql = postgres(url!, { max: 4, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await sql.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(sql);
    userId = newId(); station = newId(); scrap = newId(); tmt = newId(); supplier = newId(); customer = newId();
    await sql`INSERT INTO users (id, username, full_name, password_hash) VALUES (${userId}, 'gate1', 'Gate One', 'x')`;
    await sql`INSERT INTO stations (id, name) VALUES (${station}, 'Main bridge')`;
    await sql`INSERT INTO items (id, code, names, type, base_unit, batch_tracked, diameter_mm, grade, standard_length_m) VALUES (${tmt}, 'TMT12', ${JSON.stringify({ en: 'TMT 12 mm' })}::jsonb, 'finished_product', 'kg', true, 12, 'Fe500D', 12)`;
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${scrap}, 'SCR-1', ${JSON.stringify({ en: 'Steel scrap' })}::jsonb, 'scrap', 'kg')`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${supplier}, 'S1', 'supplier', ${JSON.stringify({ en: 'Metro Scrap', hi: 'मेट्रो स्क्रैप' })}::jsonb)`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${customer}, 'C1', 'customer', ${JSON.stringify({ en: 'BuildCo' })}::jsonb)`;
    actor = { userId, label: 'Gate One', can: (p) => ALL.includes(p) };
    operator = { userId, label: 'Operator', can: (p) => ['weighbridge.view', 'weighbridge.operate'].includes(p) };
  });
  afterAll(async () => {
    await sql?.end();
    if (!url) return;
    const admin = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('buys scrap end to end: net = loaded arrival - empty departure, one lot numbered like the report', async () => {
    const t = await open('buy', supplier, scrap, { referenceNo: 'DN-77', driverName: 'Ramesh', driverPhone: '9000000001' });
    expect(t.reportNo).toMatch(/^WB-\d{4}-\d{6}$/);
    expect(t.status).toBe('open');
    const a = await pass(t.id, 'arrival', 'MH 12 AB 1234', '18500.000');
    expect(a.transaction.status).toBe('arrival_done');
    expect(a.transaction.plateFrontConfirmed).toBe('MH12AB1234');
    expect(a.blocking).toEqual([]);
    expect((await listOnSite({ tx: orm as never })).map((r) => r.id)).toContain(t.id);
    const found = await matchOnSite('MH12AB1234', { tx: orm as never });
    expect(found.kind).toBe('exact');
    expect(found.match?.id).toBe(t.id);

    const d = await pass(t.id, 'departure', 'MH12AB1234', '7250.500');
    expect(d.transaction.status).toBe('departure_done');
    expect(d.transaction.netKg).toBe('11249.500');
    const closed = await close(t.id);
    expect(closed.replayed).toBe(false);
    expect(closed.transaction).toMatchObject({ status: 'closed', grossKg: '18500.000', tareKg: '7250.500', netKg: '11249.500' });
    expect(closed.movements).toHaveLength(1);
    expect(await getStockOnHand(scrap, { tx: orm as never })).toBe('11249.500');
    const lot = (await listLots(scrap, { tx: orm as never }))[0]!;
    expect(lot).toMatchObject({ lotNo: t.reportNo, sourceType: 'weighbridge_transaction', sourceId: t.id, supplierId: supplier, qtyReceived: '11249.500' });

    const detail = (await getTransaction(t.id, { tx: orm as never }))!;
    expect(detail.passes.map((p) => [p.kind, p.images.length])).toEqual([['arrival', 4], ['departure', 4]]);
    expect(detail.stockLinks).toMatchObject([{ lotNo: t.reportNo, qtyBase: '11249.500' }]);
    expect(detail.events.map((e) => e.kind)).toEqual(['opened', 'arrival_recorded', 'departure_recorded', 'closed', 'stock_posted']);
    expect(detail.passes[0]!.scaleReading?.rawText).toBe('18500.000');
    expect((await getReportData(t.id, { tx: orm as never }))!.reportNo).toBe(t.reportNo);
    expect((await sql`SELECT count(*)::int AS n FROM audit_log WHERE entity_id = ${t.id} AND action LIKE 'weighbridge.%'`)[0]!.n).toBeGreaterThanOrEqual(4);
  });

  it('closing again posts nothing twice, and the whole offline sequence replays exactly once', async () => {
    const tId = newId();
    const aId = newId();
    const dId = newId();
    const plate = 'KA01AA1111';
    const sa = await shots(plate, '20000');
    const sd = await shots(plate, '8000');
    const sequence = async () => {
      const o = await run((tx) => openTransaction(tx, { id: tId, type: 'buy', partyId: supplier, itemId: scrap, stationId: station }, { actor }));
      const a = await run((tx) => recordPass(tx, { id: aId, transactionId: tId, kind: 'arrival', weightKg: '20000', weightSource: 'ocr', plateFront: plate, ...sa }, { actor }));
      const d = await run((tx) => recordPass(tx, { id: dId, transactionId: tId, kind: 'departure', weightKg: '8000', weightSource: 'ocr', plateFront: plate, ...sd }, { actor }));
      const c = await close(tId);
      return { o, a, d, c };
    };
    const before = await getStockOnHand(scrap, { tx: orm as never });
    const first = await sequence();
    expect([first.o.replayed, first.a.replayed, first.d.replayed, first.c.replayed]).toEqual([false, false, false, false]);
    const second = await sequence();
    expect([second.o.replayed, second.a.replayed, second.d.replayed, second.c.replayed]).toEqual([true, true, true, true]);
    expect(second.o.transaction.reportNo).toBe(first.o.transaction.reportNo);
    expect(second.c.movements.map((m) => m.number)).toEqual(first.c.movements.map((m) => m.number));
    const after = await getStockOnHand(scrap, { tx: orm as never });
    expect(Number(after) - Number(before)).toBe(12000);
    expect((await sql`SELECT count(*)::int AS n FROM weighbridge_passes WHERE transaction_id = ${tId}`)[0]!.n).toBe(2);
  });

  it('refuses a second weighing out of order or twice', async () => {
    const t = await open('buy', supplier, scrap);
    expect(await code(pass(t.id, 'departure', 'AA11BB2222', '5000'))).toBe('arrival_required');
    await pass(t.id, 'arrival', 'AA11BB2222', '15000');
    expect(await code(pass(t.id, 'arrival', 'AA11BB2222', '15000'))).toBe('pass_exists');
    expect(await code(close(t.id))).toBe('departure_required');
    await run((tx) => cancelTransaction(tx, { transactionId: t.id, reason: 'Truck turned away' }, { actor }));
  });

  it('never blocks the queue on a broken camera, but needs a reason and flags it', async () => {
    const t = await open('buy', supplier, scrap);
    const s = await shots('GJ05CC3333', '16000');
    const noScale = s.images.filter((i) => i.slot !== 'fourth');
    const base = { transactionId: t.id, kind: 'arrival', weightKg: '16000', weightSource: 'ocr', scaleReadingId: s.scaleReadingId, plateFront: 'GJ05CC3333' };
    expect(await code(run((tx) => recordPass(tx, { ...base, images: noScale }, { actor })))).toBe('missing_image_reason');
    const withReason = await run((tx) => recordPass(tx, { ...base, images: [...noScale, { slot: 'fourth', missingReason: 'Camera 4 offline' }] }, { actor }));
    expect(withReason.transaction.status).toBe('arrival_done');
    expect(withReason.flags.map((f) => f.code)).toContain('missing_image');
    expect(withReason.blocking).toEqual([]);
    const detail = (await getTransaction(t.id, { tx: orm as never }))!;
    expect(detail.passes[0]!.images.find((i) => i.slot === 'fourth')).toMatchObject({ evidenceId: null, missingReason: 'Camera 4 offline' });

    // An administrator may decide that a missing picture blocks closing.
    await setSettings({ blockClose: { plateDisagree: true, plateChanged: true, implausible: true, netNotPositive: true, missingImage: true } });
    await pass(t.id, 'departure', 'GJ05CC3333', '6000');
    expect(await code(close(t.id))).toBe('blocking_flags');
    await run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'Camera was broken, seen by supervisor' }, { actor }));
    expect((await close(t.id)).transaction.status).toBe('closed');
    await setSettings({ blockClose: { plateDisagree: true, plateChanged: true, implausible: true, netNotPositive: true, missingImage: false } });
  });

  it('blocks closing on disagreeing plates until overridden with a reason by someone allowed', async () => {
    const t = await open('buy', supplier, scrap);
    const s = await shots('TN09DD4444', '14000', 'TN09XX9999');
    const a = await run((tx) => recordPass(tx, { transactionId: t.id, kind: 'arrival', weightKg: '14000', weightSource: 'ocr', plateFront: 'TN09DD4444', plateRear: 'TN09XX9999', ...s }, { actor }));
    expect(a.blocking.map((f) => f.code)).toEqual(['plates_disagree']);
    await pass(t.id, 'departure', 'TN09DD4444', '5000');
    expect(await code(close(t.id))).toBe('blocking_flags');
    expect(await code(run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'same truck' }, { actor: operator })))).toBe('permission_denied');
    expect(await code(run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'x' }, { actor })))).toBe('invalid_input');
    const done = await run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'Front plate is a trailer plate' }, { actor }));
    expect(done.resolved).toEqual(['plates_disagree']);
    expect(done.passes[0]!.verificationStatus).toBe('overridden');
    expect(done.passes[0]!.flags[0]!.resolved).toMatchObject({ reason: 'Front plate is a trailer plate', byLabel: 'Gate One' });
    expect((await close(t.id)).transaction.status).toBe('closed');
  });

  it('a changed value drops the override it had; unconfirmed weighings cannot be closed', async () => {
    const t = await open('buy', supplier, scrap);
    await pass(t.id, 'arrival', 'UP32EE5555', '250000');
    await pass(t.id, 'departure', 'UP32EE5555', '9000', { verified: false });
    await run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'Heavy but real' }, { actor }));
    const afterOverride = (await getTransaction(t.id, { tx: orm as never }))!;
    expect(afterOverride.openFlags).toEqual([]);
    expect(await code(close(t.id))).toBe('pass_unverified');
    const arrivalId = afterOverride.passes[0]!.id;
    const fixed = await run((tx) => verifyPass(tx, { passId: arrivalId, weightKg: '260000' }, { actor }));
    expect(fixed.pass.weightSource).toBe('ocr_corrected');
    expect(fixed.blocking.map((f) => f.code)).toEqual(['weight_implausible']);
    await run((tx) => verifyPass(tx, { passId: arrivalId, weightKg: '26000' }, { actor }));
    const departureId = afterOverride.passes[1]!.id;
    await run((tx) => verifyPass(tx, { passId: departureId }, { actor }));
    const closed = await close(t.id);
    expect(closed.transaction.netKg).toBe('17000.000');
    const events = (await getTransaction(t.id, { tx: orm as never }))!.events.map((e) => e.kind);
    expect(events).toContain('weight_corrected');
  });

  it('gross below tare can never be overridden, and a negative net never closes', async () => {
    const t = await visit('buy', supplier, scrap, 'RJ14FF6666', '6000', '9000');
    const detail = (await getTransaction(t.id, { tx: orm as never }))!;
    expect(detail.openFlags.map((f) => f.code)).toEqual(['gross_below_tare']);
    expect(await code(run((tx) => overrideFlags(tx, { transactionId: t.id, reason: 'please close' }, { actor })))).toBe('override_not_allowed');
    expect(await code(close(t.id))).toBe('blocking_flags');
    await run((tx) => verifyPass(tx, { passId: detail.passes[0]!.id, weightKg: '12000' }, { actor }));
    expect((await close(t.id)).transaction.netKg).toBe('3000.000');
  });

  it('manual weight needs permission, the setting and a reason, and is flagged', async () => {
    const t = await open('buy', supplier, scrap);
    const s = await shots('MP04GG7777', '1');
    const manual = { transactionId: t.id, kind: 'arrival', weightKg: '15500', weightSource: 'manual', plateFront: 'MP04GG7777', images: s.images };
    expect(await code(run((tx) => recordPass(tx, { ...manual, manualReason: 'Display unreadable' }, { actor: operator })))).toBe('permission_denied');
    expect(await code(run((tx) => recordPass(tx, manual, { actor })))).toBe('reason_required');
    const done = await run((tx) => recordPass(tx, { ...manual, manualReason: 'Display unreadable' }, { actor }));
    expect(done.flags).toMatchObject([{ code: 'manual_weight', blocking: false, params: { reason: 'Display unreadable' } }]);
    await setSettings({ allowManualWeight: false });
    const u = await open('buy', supplier, scrap);
    expect(await code(run((tx) => recordPass(tx, { ...manual, transactionId: u.id, manualReason: 'Display unreadable' }, { actor })))).toBe('manual_weight_not_allowed');
    await setSettings({ allowManualWeight: true });
  });

  it('sells scrap: net = loaded departure - empty arrival, and stock cannot go below zero', async () => {
    const before = await getStockOnHand(scrap, { tx: orm as never });
    const t = await visit('sell', customer, scrap, 'DL01HH8888', '9000.250', '12500.750');
    const closed = await close(t.id);
    expect(closed.transaction).toMatchObject({ grossKg: '12500.750', tareKg: '9000.250', netKg: '3500.500' });
    expect(closed.movements[0]).toMatchObject({ kind: 'dispatch', qtyBase: '3500.500' });
    expect(Number(await getStockOnHand(scrap, { tx: orm as never }))).toBeCloseTo(Number(before) - 3500.5, 3);

    const big = await visit('sell', customer, scrap, 'DL01HH9999', '9000', '99000');
    const failure = await close(big.id).catch((e) => e);
    expect(failure).toBeInstanceOf(InventoryError);
    expect((failure as InventoryError).code).toBe('dispatch_blocked');
    expect((await getTransaction(big.id, { tx: orm as never }))!.status).toBe('departure_done');
    expect((await sql`SELECT count(*)::int AS n FROM weighbridge_allocations WHERE transaction_id = ${big.id}`)[0]!.n).toBe(0);
  });

  it('sells finished product against released batches within the allocation tolerance', async () => {
    const mk = async (kg: string) => {
      const b = await run((tx) => createBatch(tx, { productItemId: tmt, heatNumber: 'H-9', actor }));
      await run((tx) => issueToBatch(tx, { batchId: b.id, lines: [{ itemId: scrap, quantity: kg }], actor }));
      await run((tx) => recordOutput(tx, { batchId: b.id, quantity: kg, pieces: 100, actor }));
      await run((tx) => setBatchStatus(tx, b.id, 'released', { actor, reason: 'Tests passed' }));
      return b.id;
    };
    await run((tx) => postStockMovement(tx, { kind: 'receipt', itemId: scrap, quantity: '9000', sourceType: 'weighbridge_transaction', sourceId: 'seed', actor }));
    const b1 = await mk('4000');
    const b2 = await mk('3000');
    const t = await visit('sell', customer, tmt, 'HR26JJ1212', '10000', '16990');
    expect(await code(close(t.id))).toBe('allocation_required');
    expect(await code(close(t.id, { allocations: [{ batchId: b1, weightKg: '4000' }, { batchId: b2, weightKg: '2900' }] }))).toBe('allocation_mismatch');
    expect(await code(close(t.id, { allocations: [{ batchId: b1, weightKg: '4000' }, { batchId: b1, weightKg: '2990' }] }))).toBe('allocation_invalid');
    expect(await code(close(t.id, { allocations: [{ batchId: b1, weightKg: '6990' }] }))).toBe('dispatch_blocked');
    const ok = await close(t.id, { allocations: [{ batchId: b1, weightKg: '4000' }, { batchId: b2, weightKg: '2993' }] });
    expect(ok.transaction.netKg).toBe('6990.000');
    expect(ok.movements.map((m) => [m.batchId, m.qtyBase])).toEqual(expect.arrayContaining([[b1, '4000.000'], [b2, '2993.000']]));
    expect((await getBatch(b1, { tx: orm as never }))!.status).toBe('dispatched');
    expect((await getBatch(b2, { tx: orm as never }))!.status).toBe('partially_dispatched');
    const detail = (await getTransaction(t.id, { tx: orm as never }))!;
    expect(detail.allocations.map((a) => a.weightKg).sort()).toEqual(['2993.000', '4000.000']);
    expect(detail.stockLinks).toHaveLength(2);
  });

  it('a draft batch cannot be sold from the weighbridge', async () => {
    const draft = await run((tx) => createBatch(tx, { productItemId: tmt, actor }));
    const t = await visit('sell', customer, tmt, 'HR26JJ3434', '10000', '11000');
    const failure = await close(t.id, { allocations: [{ batchId: draft.id, weightKg: '1000' }] }).catch((e) => e);
    expect((failure as InventoryError).code).toBe('dispatch_blocked');
    expect(JSON.stringify((failure as InventoryError).params)).toContain('batch_not_released');
  });

  it('keeps vehicles apart: one visit at a time, pairing by plate, pick-list otherwise', async () => {
    const one = await open('buy', supplier, scrap);
    await pass(one.id, 'arrival', 'GA03KK0001', '14000');
    const two = await open('buy', supplier, scrap);
    expect(await code(pass(two.id, 'arrival', 'GA03KK0001', '14000'))).toBe('vehicle_already_on_site');
    await pass(two.id, 'arrival', 'GA03KK0002', '15000');
    const close1 = await matchOnSite('GA03KK0Z01', { tx: orm as never });
    expect(close1.kind).toBe('close');
    expect(close1.match?.id).toBe(one.id);
    const none = await matchOnSite('ZZ99ZZ9999', { tx: orm as never });
    expect(none.kind).toBe('none');
    expect(none.picklist.map((p) => p.id)).toEqual(expect.arrayContaining([one.id, two.id]));
    await pass(one.id, 'departure', 'GA03KK0001', '5000');
    await pass(two.id, 'departure', 'GA03KK0002', '5000');
    await close(one.id);
    await close(two.id);
  });

  it('flags a departure whose plate differs from the arrival plate', async () => {
    const t = await open('buy', supplier, scrap);
    await pass(t.id, 'arrival', 'OD02LL5000', '14000');
    const d = await pass(t.id, 'departure', 'OD02MM9000', '5000');
    expect(d.blocking.map((f) => f.code)).toEqual(['plate_changed']);
    await run((tx) => overrideFlags(tx, { transactionId: t.id, codes: ['plate_changed'], reason: 'Driver swapped to the other truck' }, { actor }));
    await close(t.id);
  });

  it('cancels with a reason, only with permission, and a closed visit is frozen', async () => {
    const t = await open('buy', supplier, scrap);
    expect(await code(run((tx) => cancelTransaction(tx, { transactionId: t.id, reason: 'No show' }, { actor: operator })))).toBe('permission_denied');
    expect(await code(run((tx) => cancelTransaction(tx, { transactionId: t.id, reason: '' }, { actor })))).toBe('invalid_input');
    const cancelled = await run((tx) => cancelTransaction(tx, { transactionId: t.id, reason: 'No show' }, { actor }));
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'No show' });
    expect(await code(pass(t.id, 'arrival', 'AB12CD3456', '1000'))).toBe('transaction_final');
    expect(await code(close(t.id))).toBe('transaction_final');
    const finished = await visit('buy', supplier, scrap, 'CH01NN2000', '13000', '4000');
    await close(finished.id);
    expect(await code(run((tx) => cancelTransaction(tx, { transactionId: finished.id, reason: 'Too late' }, { actor })))).toBe('cancel_not_allowed');
    await expect(sql`UPDATE weighbridge_passes SET weight_kg = 1 WHERE transaction_id = ${finished.id}`).rejects.toThrow(/weighbridge_frozen/);
    await expect(sql`UPDATE weighbridge_transactions SET notes = 'x' WHERE id = ${finished.id}`).rejects.toThrow(/weighbridge_frozen/);
    await expect(sql`DELETE FROM weighbridge_events WHERE transaction_id = ${finished.id}`).rejects.toThrow(/append_only/);
    await expect(sql`DELETE FROM weighbridge_passes WHERE transaction_id = ${finished.id}`).rejects.toThrow(/weighbridge_no_delete/);
  });

  it('checks the party and the material at the start', async () => {
    expect(await code(run((tx) => openTransaction(tx, { type: 'buy', partyId: customer, itemId: scrap }, { actor })))).toBe('party_type_mismatch');
    expect(await code(run((tx) => openTransaction(tx, { type: 'buy', partyId: supplier, itemId: tmt }, { actor })))).toBe('item_not_allowed');
    expect(await code(run((tx) => openTransaction(tx, { type: 'buy', partyId: newId(), itemId: scrap }, { actor })))).toBe('party_not_found');
    expect(await code(run((tx) => openTransaction(tx, { type: 'buy', partyId: supplier, itemId: scrap }, { actor: { userId, label: 'x' } })))).toBe('permission_denied');
  });

  it('lists, searches, summarises, and keeps vehicles and drivers', async () => {
    const all = await listTransactions({ status: 'closed', type: 'buy' }, { tx: orm as never, limit: 100 });
    expect(all.total).toBeGreaterThan(3);
    const byPlate = await listTransactions({ q: 'mh12ab' }, { tx: orm as never });
    expect(byPlate.rows).toHaveLength(1);
    expect(byPlate.rows[0]!.plate).toBe('MH12AB1234');
    expect((await listTransactions({ q: 'मेट्रो' }, { tx: orm as never })).total).toBeGreaterThan(0);
    expect((await listTransactions({ q: 'DN-77' }, { tx: orm as never })).total).toBe(1);
    const sorted = await listTransactions({}, { tx: orm as never, sort: 'net_kg', direction: 'desc', limit: 2 });
    expect(Number(sorted.rows[0]!.netKg)).toBeGreaterThanOrEqual(Number(sorted.rows[1]!.netKg));

    const summary = await getTodaySummary({ tx: orm as never });
    expect(summary.vehiclesIn).toBeGreaterThan(5);
    expect(Number(summary.boughtKg)).toBeGreaterThan(30000);
    expect(summary.onSite).toBe(1); // the manual-weight visit above is still on site
    const hits = await searchWeighbridge('MH12', { locale: 'en', tx: orm as never });
    expect(hits.map((h) => h.kind).sort()).toEqual(['transaction', 'vehicle']);
    expect((await searchWeighbridge('WB-', { locale: 'hi', tx: orm as never })).length).toBeGreaterThan(0);

    const vehicle = await run((tx) => saveVehicle(tx, { plate: 'mh 12 ab 1234', vehicleType: 'tipper', defaultPartyId: supplier }, { actor }));
    expect(vehicle).toMatchObject({ plateNormalized: 'MH12AB1234', vehicleType: 'tipper', visits: 1 });
    expect((await listVehicles({ q: 'mh12' }, { tx: orm as never })).total).toBe(1);
    expect(await code(run((tx) => saveVehicle(tx, { plate: '#' }, { actor })))).toBe('invalid_input');
    const ramesh = (await listDrivers({ q: 'ramesh', tx: orm as never }))[0]!;
    expect(ramesh.phone).toBe('9000000001');
    const driver = await run((tx) => saveDriver(tx, { name: 'Suresh', phone: '9000000002' }, { actor }));
    expect(await code(run((tx) => saveDriver(tx, { name: 'suresh', phone: '9000000002' }, { actor })))).toBe('driver_exists');
    const t = await run((tx) => openTransaction(tx, { type: 'buy', partyId: supplier, itemId: scrap, driverId: driver.id }, { actor }));
    expect(t.transaction.driverName).toBe('Suresh');
    const edited = await run((tx) => updateDetails(tx, { transactionId: t.transaction.id, referenceNo: 'DN-2', notes: 'Wet material' }, { actor }));
    expect(edited).toMatchObject({ referenceNo: 'DN-2', notes: 'Wet material', driverName: null });
  });

  it('keeps the registry safe to edit and lists each row\'s visits', async () => {
    const add = (plate: string) => run((tx) => saveVehicle(tx, { plate, createOnly: true }, { actor }));
    expect(await code(add('mh 12 ab 1234'))).toBe('vehicle_exists');
    const spare = await add('GJ01XX0001');
    // An unused registration can be corrected; a vehicle with visits cannot.
    expect((await run((tx) => saveVehicle(tx, { id: spare.id, plate: 'GJ01XX0002' }, { actor }))).plateNormalized).toBe('GJ01XX0002');
    expect(await code(run((tx) => saveVehicle(tx, { id: spare.id, plate: 'MH12AB1234' }, { actor })))).toBe('vehicle_exists');
    const used = (await listVehicles({ q: 'mh12' }, { tx: orm as never, sort: 'plate', direction: 'asc' })).rows[0]!;
    expect(used.partyNames).not.toBeNull();
    expect(await code(run((tx) => saveVehicle(tx, { id: used.id, plate: 'MH12AB9999' }, { actor })))).toBe('plate_locked');
    expect((await listTransactions({ vehicleId: used.id }, { tx: orm as never })).total).toBeGreaterThan(0);
    expect((await listTransactions({ vehicleId: spare.id }, { tx: orm as never })).total).toBe(0);

    const suresh = (await listDrivers({ q: 'suresh', tx: orm as never }))[0]!;
    expect(await code(run((tx) => saveDriver(tx, { id: suresh.id, name: 'Ramesh', phone: '9000000001' }, { actor })))).toBe('driver_exists');
    const ramesh = (await listDrivers({ q: 'ramesh', tx: orm as never }))[0]!;
    expect((await listTransactions({ driverId: ramesh.id }, { tx: orm as never })).total).toBeGreaterThan(0);
    await run((tx) => saveDriver(tx, { id: suresh.id, name: 'Suresh', phone: '9000000002', isActive: false }, { actor }));
    expect(await countDrivers({ status: 'inactive' }, { tx: orm as never })).toBe(1);
    expect((await listDrivers({ status: 'inactive', tx: orm as never })).map((d) => d.id)).toEqual([suresh.id]);
  });

  it('stores and validates the settings', async () => {
    const s = await loadWeighbridgeSettings(orm as never);
    expect(s.requireMinimumSlots).toBe(true);
    expect(await code(run((tx) => saveWeighbridgeSettings(tx, { ...s, minWeightKg: '500', maxWeightKg: '100' }, { actor })))).toBe('weight_limits_invalid');
    expect(await code(run((tx) => saveWeighbridgeSettings(tx, { ...s, plateThreshold: 0.9 }, { actor })))).toBe('invalid_input');
    expect(await code(run((tx) => saveWeighbridgeSettings(tx, s, { actor: operator })))).toBe('permission_denied');
    const saved = await run((tx) => saveWeighbridgeSettings(tx, { ...s, allocationToleranceKg: '10', autoFullscreen: true }, { actor }));
    expect((await loadWeighbridgeSettings(orm as never))).toEqual(saved);
    await run((tx) => saveWeighbridgeSettings(tx, s, { actor }));
    expect((await note(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'weighbridge.settings.update'`))[0]!.n).toBeGreaterThanOrEqual(2);
  });

  describe('archive and reports', () => {
    const ctx = { locale: 'en' as const, timeZone: 'UTC', userId: '' };
    const collect = async (found: AsyncIterable<Record<string, unknown>>) => { const out: Record<string, unknown>[] = []; for await (const r of found) out.push(r); return out; };
    const db = () => orm as never;
    let fixed: string, plain: string, other: string, party: string;

    beforeAll(async () => {
      party = newId();
      await sql`INSERT INTO parties (id, code, type, names) VALUES (${party}, 'S9', 'supplier', ${JSON.stringify({ en: 'Report Supplier' })}::jsonb)`;
      const a = await open('buy', party, scrap, { referenceNo: 'REP-1' });
      await pass(a.id, 'arrival', 'RJ14RP0001', '15000', { weightSource: 'ocr_corrected', weightKg: '15100' });
      await pass(a.id, 'departure', 'RJ14RP0001', '5000');
      await close(a.id);
      const b = await visit('buy', party, scrap, 'RJ14RP0002', '9000', '4000');
      await close(b.id);
      const c = await open('buy', party, scrap);
      await run((tx) => cancelTransaction(tx, { transactionId: c.id, reason: 'Left the queue' }, { actor }));
      fixed = a.id; plain = b.id; other = c.id; ctx.userId = userId;
    });

    it('filters by material, operator and corrections', async () => {
      const ids = async (f: Record<string, unknown>) => (await listTransactions({ partyId: party, status: 'closed', ...f }, { tx: db(), limit: 50, offset: 0, sort: 'opened_at', direction: 'asc' })).rows.map((r) => r.id).sort();
      expect(await ids({ itemId: scrap, operatorId: userId })).toEqual([fixed, plain].sort());
      expect(await ids({ itemId: tmt })).toEqual([]);
      expect(await ids({ operatorId: newId() })).toEqual([]);
      expect(await ids({ corrections: true })).toEqual([fixed]);
      expect(await ids({ corrections: false })).toEqual([plain]);
      expect((await listHistory({ partyId: party, corrections: true }, { tx: db(), limit: 50, offset: 0, sort: 'closed_at', direction: 'desc' })).rows.map((r) => r.id)).toEqual([fixed]);
      const options = await historyOptions({ tx: db() });
      expect(options.parties.map((o) => o.id)).toContain(party);
      expect(options.items.map((o) => o.id)).toContain(scrap);
      expect(options.operators.map((o) => o.id)).toEqual([userId]);
    });

    it('exports every visit with both weighings', async () => {
      const rows = await collect(recordRows({ partyId: party }, ctx, db()));
      expect(rows.map((r) => r.id).sort()).toEqual([fixed, plain, other].sort());
      const row = rows.find((r) => r.id === fixed)!;
      expect(row).toMatchObject({ party: 'Report Supplier', partyCode: 'S9', reference: 'REP-1', arrivalKg: '15100.000', departureKg: '5000.000', net: '10100.000', issued: 0 });
      expect(String(row.pictureHashes).split('; ')).toHaveLength(8);
      expect(rows.find((r) => r.id === other)).toMatchObject({ cancelReason: 'Left the queue', cancelledBy: 'Gate One', arrivalKg: null });
    });

    it('summarises tonnes and rates, and lists a party statement and the exceptions', async () => {
      const summary = await collect(summaryRows({ partyId: party }, 'month', ctx, db()));
      expect(summary).toEqual([expect.objectContaining({ party: 'Report Supplier', vehicles: 2, bought: '15.100000', sold: null })]);
      const rates = await collect(rateRows({ partyId: party }, 'day', ctx, db()));
      expect(rates).toEqual([expect.objectContaining({ vehicles: 2, weighings: 4, read: 4, corrected: 1, manual: 0, pictures: 16, missing: 0, correctedRate: '25.0', manualRate: '0.0', missingRate: '0.0' })]);
      expect(await collect(statementRows({}, ctx, db()))).toEqual([]);
      const statement = await collect(statementRows({ partyId: party }, ctx, db()));
      expect(statement.map((r) => [r.bought, r.sold])).toEqual([['10100.000', null], ['5000.000', null]]);
      const exceptions = await collect(exceptionRows({ partyId: party }, undefined, ctx, db()));
      expect(exceptions.map((r) => r.exception)).toEqual(expect.arrayContaining(['Weight corrected', 'Visit cancelled']));
      expect(await collect(exceptionRows({ partyId: party }, 'cancelled', ctx, db()))).toHaveLength(1);
    });

    it('downloads many reports at once, and the reprint rule covers each of them', async () => {
      const get = (ids: string[], format: 'pdf' | 'zip', canReprint: boolean) =>
        run((tx) => bulkReports(tx, { ids, format, locale: 'en', canReprint, baseUrl: 'http://plant.test' }, { actor, now: new Date(), ip: '127.0.0.1', mutationId: null }));
      expect(await code(get([other], 'pdf', true))).toBe('report_not_ready');
      const pdf = await get([fixed, plain], 'pdf', false);
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.count).toBe(2);
      expect(await code(get([fixed, plain], 'zip', false))).toBe('bulk_reprint_not_allowed');
      const zip = await JSZip.loadAsync((await get([fixed, plain], 'zip', true)).body);
      expect(Object.keys(zip.files)).toHaveLength(2);
      expect((await zip.files[Object.keys(zip.files)[0]!]!.async('nodebuffer')).subarray(0, 5).toString()).toBe('%PDF-');
      expect((await collect(recordRows({ partyId: party }, ctx, db()))).find((r) => r.id === plain)!.issued).toBe(2);
    }, 120_000);
  });
});

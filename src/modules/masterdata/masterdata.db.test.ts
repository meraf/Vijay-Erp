import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql, one, rows, type Executor } from '@/modules/inventory/server/sql';
import { buildSnapshot, createItem, createItemCategory, createParty, createUnit, deactivateItem, deactivateParty, getItem, importCsv, listItems, listParties, listUnits, setConversion, updateItem, updateUnit } from './server';
import { itemListQuery, partyListQuery } from './lib/schemas';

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
const manager = { userId: null, label: 'Test', can: () => true };
const viewer = { userId: null, label: 'Viewer', can: (p: string) => p === 'masterdata.view' };
const ctx = { actor: manager, now: new Date('2026-12-01T08:00:00Z') };

d('master data services (PostgreSQL)', () => {
  beforeAll(() => { pg = postgres(url!, { max: 1 }); orm = drizzle(pg); });
  afterAll(async () => { await pg.end(); });

  it('creates, lists, updates and audits items', () => trial(async (tx) => {
    const cat = await createItemCategory(tx, { names: { en: 'Rebar T' } }, ctx);
    const item = await createItem(tx, { code: 'tt-r12', names: { en: 'Rebar 12', am: 'ዘንግ' }, type: 'finished_product', baseUnit: 'kg', allowedUnits: ['t', 'bundle', 'm'], diameterMm: '12', standardLengthM: '12', bundlePieces: 10, categoryId: cat.id, minStock: '5' }, ctx);
    expect(item).toMatchObject({ code: 'TT-R12', kgPerMetre: '0.888000', minStock: '5.000', allowedUnits: ['kg', 'bundle', 'm', 't'] });
    expect(await codeOf(createItem(tx, { code: 'TT-r12', names: { en: 'Dup' }, type: 'consumable', baseUnit: 'kg' }, ctx))).toBe('code_taken');
    expect(await codeOf(createItem(tx, { code: 'TT-X', names: { en: 'X' }, type: 'raw_material', baseUnit: 'kg', diameterMm: '12' }, ctx))).toBe('spec_only_finished');
    const page = await listItems(tx, itemListQuery.parse({ q: 'tt-r', type: 'finished_product', sort: 'name', dir: 'desc' }));
    expect(page.total).toBe(1);
    const changed = await updateItem(tx, item.id, { names: { en: 'Rebar 12 mm' }, minStock: null }, ctx);
    expect(changed).toMatchObject({ minStock: null, names: { en: 'Rebar 12 mm' } });
    expect((await updateItem(tx, item.id, { notes: null }, ctx)).updatedAt).toBe(changed.updatedAt);
    const audits = await rows<{ action: string }>(tx, sql`SELECT action FROM audit_log WHERE entity_id = ${item.id} ORDER BY seq`);
    expect(audits.map((a) => a.action)).toEqual(['masterdata.item.create', 'masterdata.item.update']);
  }));

  it('blocks type/base unit changes and deactivation while an item is in use or in stock', () => trial(async (tx) => {
    const item = await createItem(tx, { code: 'TT-S1', names: { en: 'Scrap' }, type: 'scrap', baseUnit: 'kg', scrapGrade: 'HMS' }, ctx);
    await tx.execute(sql`INSERT INTO stock_balances (item_id, qty_base) VALUES (${item.id}::uuid, 12.5)`);
    expect(await codeOf(updateItem(tx, item.id, { baseUnit: 't' }, ctx))).toBe('item_in_use');
    expect(await codeOf(deactivateItem(tx, item.id, false, ctx))).toBe('item_has_stock');
    await tx.execute(sql`UPDATE stock_balances SET qty_base = 0 WHERE item_id = ${item.id}::uuid`);
    expect((await deactivateItem(tx, item.id, false, ctx)).isActive).toBe(false);
    expect((await deactivateItem(tx, item.id, true, ctx)).isActive).toBe(true);
    expect((await getItem(tx, item.id)).code).toBe('TT-S1');
  }));

  it('manages parties and units', () => trial(async (tx) => {
    const p = await createParty(tx, { code: 'tt-p1', type: 'both', names: { en: 'Acme' }, phones: ['+251911000000'], email: 'A@x.com', taxIds: [{ label: 'TIN', value: '1' }] }, ctx);
    expect(p).toMatchObject({ code: 'TT-P1', email: 'a@x.com', phones: ['+251911000000'], taxIds: [{ label: 'TIN', value: '1' }] });
    expect((await listParties(tx, partyListQuery.parse({ q: 'acme' }))).total).toBe(1);
    expect((await deactivateParty(tx, p.id, false, ctx)).isActive).toBe(false);
    const u = await createUnit(tx, { code: 'coil', names: { en: 'Coil' }, dimension: 'mass', factor: '250' }, ctx);
    expect(u).toMatchObject({ factor: '250', isSystem: false });
    expect((await setConversion(tx, 'coil', '260.5', ctx)).factor).toBe('260.5');
    expect(await codeOf(setConversion(tx, 'kg', '2', ctx))).toBe('system_unit_locked');
    expect((await updateUnit(tx, 'kg', { names: { en: 'Kilogram', hi: 'किलोग्राम', am: 'ኪሎግራም', om: 'Kiiloogiraamii' } }, ctx)).names.en).toBe('Kilogram');
    const all = await listUnits(tx);
    for (const unit of all.filter((x) => x.isSystem)) expect(Object.keys(unit.names).sort(), unit.code).toEqual(['am', 'en', 'hi', 'om']);
  }));

  it('imports CSV all or nothing', () => trial(async (tx) => {
    const head = 'code,name_en,type,base_unit\n';
    const bad = await importCsv(tx, 'items', `${head}TT-A,Good,consumable,kg\nTT-B,Bad,consumable,stone\n`, { commit: false, onExisting: 'update' }, ctx);
    expect(bad.counts).toMatchObject({ create: 1, error: 1 });
    expect(await codeOf(importCsv(tx, 'items', `${head}TT-A,Good,consumable,kg\nTT-B,Bad,consumable,stone\n`, { commit: true, onExisting: 'update' }, ctx))).toBe('import_has_errors');
    expect(await one(tx, sql`SELECT 1 FROM items WHERE code = 'TT-A'`)).toBeUndefined();
    const done = await importCsv(tx, 'items', `${head}TT-A,Good,consumable,kg\nTT-C,Also good,consumable,t\n`, { commit: true, onExisting: 'update' }, ctx);
    expect(done).toMatchObject({ committed: true, counts: { create: 2 } });
    const again = await importCsv(tx, 'items', `${head}TT-A,Good,consumable,kg\nTT-C,Renamed,consumable,t\n`, { commit: true, onExisting: 'update' }, ctx);
    expect(again.counts).toMatchObject({ unchanged: 1, update: 1 });
    expect((await one<{ n: string }>(tx, sql`SELECT names->>'en' AS n FROM items WHERE code = 'TT-C'`))?.n).toBe('Renamed');
    const parties = await importCsv(tx, 'parties', 'code,type,name_en,phones\nTT-S,supplier,Steel,+251900000000\n', { commit: true, onExisting: 'update' }, ctx);
    expect(parties.counts.create).toBe(1);
    expect((await one<{ action: string }>(tx, sql`SELECT action FROM audit_log WHERE action = 'masterdata.import' ORDER BY seq DESC LIMIT 1`))?.action).toBe('masterdata.import');
  }));

  it('builds a snapshot whose ETag only changes with content and role', () => trial(async (tx) => {
    await createItem(tx, { code: 'TT-SN', names: { en: 'Snap' }, type: 'consumable', baseUnit: 'kg', notes: 'private' }, ctx);
    await createParty(tx, { code: 'TT-SP', type: 'supplier', names: { en: 'Snap party' }, contactPerson: 'Secret Person' }, ctx);
    const full = await buildSnapshot(tx, manager.can);
    const again = await buildSnapshot(tx, manager.can);
    expect(again.etag).toBe(full.etag);
    const slim = await buildSnapshot(tx, viewer.can);
    expect(slim.etag).not.toBe(full.etag);
    expect(JSON.stringify(slim.data)).not.toContain('Secret Person');
    expect(JSON.stringify(full.data)).toContain('Secret Person');
    expect(JSON.stringify(full.data)).not.toContain('private');
    expect(Object.keys(full.data.settings)).toContain('localization.time_zone');
    await createItem(tx, { code: 'TT-SN2', names: { en: 'Snap 2' }, type: 'consumable', baseUnit: 'kg' }, ctx);
    expect((await buildSnapshot(tx, manager.can)).etag).not.toBe(full.etag);
  }));
});

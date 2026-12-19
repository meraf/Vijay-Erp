import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { etagMatches } from '@/modules/files/lib/purposes';
import { itemsToCsv, matchColumns, parseCsv, partiesToCsv, planItemImport, planPartyImport, templateCsv, toData, type ItemPlanCtx } from './lib/csv';
import { convertQuantity } from './lib/convert';
import { columnLabels, importWords } from './lib/messages';
import { normalizeItem, theoreticalKgPerMetre } from './lib/rules';
import { itemCreateSchema, itemPatchSchema, unitCreateSchema } from './lib/schemas';
import { shapeSnapshot, snapshotEtag } from './lib/snapshot';
import { LOCALES, type CategoryRecord, type ItemRecord, type PartyRecord, type UnitRecord } from './lib/types';

const unit = (code: string, dimension: UnitRecord['dimension'], factor: string | null, names = { en: code }): UnitRecord => ({ code, dimension, factor, names, isSystem: true });
const units = new Map<string, UnitRecord>([
  ['kg', unit('kg', 'mass', '1')], ['t', unit('t', 'mass', '1000')], ['g', unit('g', 'mass', '0.001')],
  ['pcs', unit('pcs', 'count', '1')], ['bundle', unit('bundle', 'count', null)], ['m', unit('m', 'length', '1')], ['mm', unit('mm', 'length', '0.001')],
].map(([k, v]) => [k as string, v as UnitRecord]));
const categories: CategoryRecord[] = [{ id: '018f0000-0000-7000-8000-000000000001', names: { en: 'Rebar', hi: 'सरिया' }, isActive: true }];
const words = importWords();
const labels = columnLabels();
const ctx = (existing: ItemPlanCtx['existing'] = new Map(), onExisting: ItemPlanCtx['onExisting'] = 'update'): ItemPlanCtx => ({ labels, words, onExisting, units, categories, existing });

describe('CSV reader', () => {
  it('handles BOM, quotes, doubled quotes, CRLF and multi-line cells', () => {
    const { rows } = parseCsv('\uFEFFa,b,c\r\n1,"x, y","say ""hi"""\r\n\r\n"line1\nline2",2,3\r\n');
    expect(rows).toEqual([['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['line1\nline2', '2', '3']]);
  });
  it('detects semicolon and tab delimiters', () => {
    expect(parseCsv('a;b\n1;2').rows).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2').rows[1]).toEqual(['1', '2']);
  });
  it('restores a phone number that the export protected against formulas', () => {
    const header = templateCsv('parties', 'en', labels);
    expect(header.startsWith('\uFEFF')).toBe(true);
    const party = { id: 'p', code: 'S1', type: 'supplier', names: { en: 'Steel Co' }, contactPerson: null, phones: ['+251911000000'], email: null, address: null, taxIds: [], notes: null, isActive: true, createdAt: '', updatedAt: '' } as PartyRecord;
    const csv = partiesToCsv([party], 'en', labels);
    expect(csv).toContain("'+251911000000");
    const plan = planPartyImport(parseCsv(csv).rows, { labels, words, onExisting: 'update', existing: new Map([['S1', party]]) });
    expect(plan.rows[0]).toMatchObject({ action: 'unchanged', errors: [] });
  });
});

describe('column matching', () => {
  it('accepts keys and the labels of every language', () => {
    for (const locale of LOCALES) {
      const header = templateCsv('items', locale, labels).replace('\uFEFF', '').trim().split(',');
      const map = matchColumns('items', header, labels);
      expect(map.missing, locale).toEqual([]);
      expect(map.unknown, locale).toEqual([]);
    }
    expect(matchColumns('items', ['code', 'name_en', 'type'], labels).missing).toEqual(['base_unit']);
  });
});

describe('item rules', () => {
  const base = { code: 'r12', names: { en: 'Rebar 12' }, type: 'finished_product' as const, baseUnit: 'kg' };
  const run = (extra: Record<string, unknown>) => normalizeItem(itemCreateSchema.parse({ ...base, ...extra }), units);

  it('fills the theoretical weight per metre from the diameter (IS 1786)', () => {
    expect(theoreticalKgPerMetre('12')).toBe('0.888');
    expect(run({ diameterMm: '12' }).value?.kgPerMetre).toBe('0.888000');
  });
  it('converts with item-specific factors and refuses what it cannot convert', () => {
    const ok = run({ diameterMm: '12', standardLengthM: '12', bundlePieces: 10, allowedUnits: ['t', 'pcs', 'bundle', 'm'] });
    expect(ok.errors).toEqual([]);
    expect(ok.value?.allowedUnits).toEqual(['kg', 'bundle', 'm', 'pcs', 't']);
    const d = ok.value!;
    const item = { kgPerMetre: d.kgPerMetre, standardLengthM: d.standardLengthM, bundlePieces: d.bundlePieces };
    const u = (c: string) => units.get(c)!;
    expect(convertQuantity('2', u('bundle'), u('kg'), item)).toBe('213.120');
    expect(convertQuantity('100', u('m'), u('kg'), item)).toBe('88.800');
    expect(convertQuantity('1', u('pcs'), u('kg'), { ...item, kgPerPiece: '10.656' })).toBe('10.656');
    expect(run({ allowedUnits: ['m'] }).errors).toEqual([{ field: 'allowedUnits', code: 'unit_not_convertible', params: { unit: 'm' } }]);
    expect(run({ allowedUnits: ['bundle'] }).errors.map((e) => e.code)).toContain('bundle_needs_pieces');
    expect(run({ allowedUnits: ['stone'] }).errors[0]).toMatchObject({ code: 'allowed_unit_unknown' });
  });
  it('keeps rebar fields for finished products and scrap grade for scrap', () => {
    const raw = normalizeItem(itemCreateSchema.parse({ code: 'BIL', names: { en: 'Billet' }, type: 'raw_material', baseUnit: 'kg', diameterMm: '12', grade: 'Fe500', scrapGrade: 'A' }), units);
    expect(raw.errors.map((e) => `${e.field}:${e.code}`).sort()).toEqual(['diameterMm:spec_only_finished', 'grade:spec_only_finished', 'scrapGrade:scrap_grade_only_scrap']);
    expect(normalizeItem(itemCreateSchema.parse({ code: 'SC1', names: { en: 'Heavy melting scrap' }, type: 'scrap', baseUnit: 't', scrapGrade: 'HMS 1' }), units).errors).toEqual([]);
  });
  it('validates shape: codes, decimals, names, empty patch', () => {
    expect(itemCreateSchema.safeParse({ ...base, code: ' bad code' }).success).toBe(false);
    expect(itemCreateSchema.safeParse({ ...base, diameterMm: '1,5' }).success).toBe(false);
    expect(itemCreateSchema.safeParse({ ...base, names: { en: '' } }).success).toBe(false);
    expect(itemCreateSchema.parse({ ...base, names: { en: 'A', hi: '  ' } }).names).toEqual({ en: 'A' });
    expect(itemCreateSchema.parse(base).code).toBe('R12');
    expect(itemPatchSchema.safeParse({}).success).toBe(false);
    expect(unitCreateSchema.safeParse({ code: 'coil', names: { en: 'Coil' }, dimension: 'count', factor: '0' }).success).toBe(false);
  });
});

describe('item CSV import', () => {
  const head = 'code,name_en,type,category,base_unit,allowed_units,diameter_mm,standard_length_m,bundle_pieces,batch_tracked,active';
  const plan = (body: string, c = ctx()) => planItemImport(parseCsv(`${head}\n${body}`).rows, c);

  it('previews creates and gives row-level errors without throwing', () => {
    const p = plan([
      'R12,Rebar 12,finished_product,Rebar,kg,t|bundle,12,12,10,yes,',
      'R12,Again,finished_product,,kg,,,,,,',
      'X1,Mystery,gadget,,kg,,,,,,',
      'X2,Billet,raw_material,Nothing,kg,,12,,,,',
      'X3,Billet,raw_material,,stone,,,,,,',
      'X4,Rod,finished_product,,kg,m,,,,,',
    ].join('\n'));
    expect(p.counts).toEqual({ create: 1, update: 0, unchanged: 0, error: 5 });
    const by = (code: string) => p.rows.filter((r) => r.code === code);
    expect(p.rows[0]).toMatchObject({ row: 2, action: 'create' });
    expect(p.rows[0]!.data!.data).toMatchObject({ code: 'R12', allowedUnits: ['kg', 'bundle', 't'], batchTracked: true, categoryId: categories[0]!.id, kgPerMetre: '0.888000' });
    expect(p.rows[1]!.errors[0]).toEqual({ field: 'code', code: 'duplicate_in_file', params: { row: 2 } });
    expect(by('X1')[0]!.errors.map((e) => e.code)).toContain('invalid_value');
    expect(by('X2')[0]!.errors.map((e) => `${e.field}:${e.code}`)).toEqual(expect.arrayContaining(['category:category_unknown', 'diameter_mm:spec_only_finished']));
    expect(by('X3')[0]!.errors[0]).toMatchObject({ code: 'base_unit_unknown' });
    expect(by('X4')[0]!.errors[0]).toMatchObject({ field: 'allowed_units', code: 'unit_not_convertible' });
  });
  it('reports file-level problems', () => {
    expect(planItemImport([], ctx()).fileErrors).toEqual([{ field: 'file', code: 'file_empty' }]);
    expect(planItemImport([['code', 'name_en']], ctx()).fileErrors.map((e) => e.field)).toEqual(['type', 'base_unit']);
    const many = [['code', 'name_en', 'type', 'base_unit'], ...Array.from({ length: 2001 }, (_, i) => [`C${i}`, 'x', 'consumable', 'kg'])];
    expect(planItemImport(many, ctx()).fileErrors[0]).toMatchObject({ code: 'too_many_rows' });
  });
  it('understands translated headers and values (Amharic file)', () => {
    const header = [labels.am.code, labels.am.name_en, labels.am.type, labels.am.base_unit, labels.am.batch_tracked].join(',');
    const row = ['C1', 'Welding rod', 'ፍጆታ ዕቃ', 'kg', 'አዎ'].join(',');
    const p = planItemImport(parseCsv(`${header}\n${row}`).rows, ctx());
    expect(p.rows[0]).toMatchObject({ action: 'create', errors: [] });
    expect(p.rows[0]!.data!.data).toMatchObject({ type: 'consumable', batchTracked: true });
  });
  it('updates by code, keeps blank cells, detects unchanged rows, honours onExisting', () => {
    const created = plan('R12,Rebar 12,finished_product,Rebar,kg,t,12,12,10,yes,').rows[0]!.data!.data;
    const record: ItemRecord = { ...created, id: 'i1', isActive: true, createdAt: '', updatedAt: '' };
    const existing = new Map([['R12', record]]);
    const same = plan('r12,Rebar 12,finished_product,Rebar,kg,t,12,12,10,yes,yes', ctx(existing));
    expect(same.rows[0]).toMatchObject({ action: 'unchanged', id: 'i1' });
    const blank = plan('R12,,,,,,,,,,', ctx(existing));
    expect(blank.rows[0]!.action).toBe('unchanged');
    const renamed = plan('R12,Rebar Twelve,,,,,,,,,no', ctx(existing));
    expect(renamed.rows[0]).toMatchObject({ action: 'update', id: 'i1' });
    expect(renamed.rows[0]!.data!.data.names.en).toBe('Rebar Twelve');
    expect(renamed.rows[0]!.data!.active).toBe(false);
    expect(plan('R12,Rebar Twelve,,,,,,,,,', ctx(existing, 'skip')).rows[0]!.action).toBe('unchanged');
    expect(plan('R12,Rebar Twelve,,,,,,,,,', ctx(existing, 'error')).rows[0]!.errors[0]).toMatchObject({ code: 'code_taken' });
  });
  it('exports a file that imports back unchanged', () => {
    const data = plan('R12,Rebar 12,finished_product,Rebar,kg,t|bundle,12,12,10,yes,').rows[0]!.data!.data;
    const record: ItemRecord = { ...data, id: 'i1', isActive: true, createdAt: '', updatedAt: '' };
    const csv = itemsToCsv([record], 'hi', labels, (id) => (id ? 'Rebar' : ''));
    expect(csv).toContain(labels.hi.kg_per_metre);
    const again = planItemImport(parseCsv(csv).rows, ctx(new Map([['R12', record]])));
    expect(again.rows[0]).toMatchObject({ action: 'unchanged', errors: [] });
    expect(toData(record).allowedUnits).toEqual(['kg', 'bundle', 't']);
  });
});

describe('party CSV import', () => {
  it('parses phones and tax ids and rejects bad values', () => {
    const header = 'code,type,name_en,phones,email,tax_ids';
    const p = planPartyImport(parseCsv(`${header}\nS1,supplier,Steel Co,+251911000000|0116 000 000,A@B.COM,GST:27ABCDE1234F1Z5|TIN:123\nS2,vendor,Bad,12,not-mail,`).rows, { labels, words, onExisting: 'update', existing: new Map() });
    expect(p.rows[0]!.data!.data).toMatchObject({ phones: ['+251911000000', '0116 000 000'], email: 'a@b.com', taxIds: [{ label: 'GST', value: '27ABCDE1234F1Z5' }, { label: 'TIN', value: '123' }] });
    expect(p.rows[1]!.errors.map((e) => `${e.field}:${e.code}`)).toEqual(expect.arrayContaining(['type:invalid_value', 'phones:invalid_phone', 'email:invalid_email']));
  });
});

describe('snapshot', () => {
  const item = { id: 'i1', code: 'R12', names: { en: 'Rebar' }, type: 'finished_product', categoryId: null, baseUnit: 'kg', allowedUnits: ['kg'], minStock: null, batchTracked: false, notes: 'internal', grade: null, scrapGrade: null, diameterMm: null, kgPerMetre: null, kgPerPiece: null, standardLengthM: null, bundlePieces: null, isActive: true, createdAt: 'a', updatedAt: 'b' } as ItemRecord;
  const party = { id: 'p1', code: 'S1', type: 'supplier', names: { en: 'Steel' }, contactPerson: 'Abebe', phones: ['+251911'], email: 'a@b.c', address: 'Addis', taxIds: [], notes: 'x', isActive: true, createdAt: 'a', updatedAt: 'b' } as PartyRecord;
  const input = { items: [item], parties: [party], units: [...units.values()], categories, settings: { 'localization.time_zone': 'Africa/Addis_Ababa', 'security.password_min': 12 }, canManage: true };

  it('cuts personal data by role and drops notes, timestamps and non-listed settings', () => {
    const full = shapeSnapshot(input);
    expect(full.parties[0]).toMatchObject({ contactPerson: 'Abebe', phones: ['+251911'] });
    expect(JSON.stringify(full)).not.toMatch(/internal|createdAt|updatedAt|security\./);
    const slim = shapeSnapshot({ ...input, canManage: false });
    expect(slim.parties[0]).toEqual({ id: 'p1', code: 'S1', type: 'supplier', names: { en: 'Steel' }, isActive: true });
    expect(Object.keys(full).sort()).toEqual(['categories', 'items', 'parties', 'settings', 'units']);
  });
  it('gives the same ETag for the same content and a new one after any change or for another role', async () => {
    const a = await snapshotEtag(shapeSnapshot(input));
    const reordered = { ...input, items: [{ ...Object.fromEntries(Object.entries(item).reverse()) } as ItemRecord] };
    expect(await snapshotEtag(shapeSnapshot(reordered))).toBe(a);
    expect(a).toMatch(/^"md-[0-9a-f]{32}"$/);
    expect(await snapshotEtag(shapeSnapshot({ ...input, items: [{ ...item, names: { en: 'Rebar!' } }] }))).not.toBe(a);
    expect(await snapshotEtag(shapeSnapshot({ ...input, items: [{ ...item, notes: 'changed', updatedAt: 'z' }] }))).toBe(a);
    expect(await snapshotEtag(shapeSnapshot({ ...input, canManage: false }))).not.toBe(a);
  });
  it('matches If-None-Match the way the route does', async () => {
    const tag = await snapshotEtag(shapeSnapshot(input));
    expect(etagMatches(tag, tag)).toBe(true);
    expect(etagMatches(`W/${tag}`, tag)).toBe(true);
    expect(etagMatches('"other"', tag)).toBe(false);
    expect(etagMatches(null, tag)).toBe(false);
  });
});

describe('messages and seeds', () => {
  const root = path.resolve(__dirname, '../../..');
  const load = (l: string) => JSON.parse(readFileSync(path.join(root, `messages/${l}/masterdata.json`), 'utf8'));
  const flat = (o: unknown, p = ''): string[] => (typeof o === 'object' && o ? Object.entries(o).flatMap(([k, v]) => flat(v, p ? `${p}.${k}` : k)) : [p]);

  it('has the same keys in all four languages and no empty text', () => {
    const en = flat(load('en')).sort();
    for (const l of LOCALES) {
      expect(flat(load(l)).sort(), l).toEqual(en);
      expect(JSON.stringify(load(l))).not.toContain('""');
    }
  });
  it('translates every error code the module can raise', () => {
    const files = ['lib/rules.ts', 'lib/schemas.ts', 'lib/csv.ts', ...readdirSync(path.join(__dirname, 'server')).map((f) => `server/${f}`)];
    const codes = new Set<string>();
    for (const f of files) {
      const src = readFileSync(path.join(__dirname, f), 'utf8');
      for (const m of src.matchAll(/(?:MasterdataError\(|code: )'([a-z_]+)'/g)) codes.add(m[1]!);
      if (f === 'lib/schemas.ts') for (const m of src.matchAll(/, '([a-z_]+)'\)/g)) codes.add(m[1]!);
    }
    const known = Object.keys(load('en').errors);
    expect([...codes].filter((c) => !known.includes(c))).toEqual([]);
    expect(codes.size).toBeGreaterThan(20);
  });
  it('seeds every built-in unit with a name in all four languages', () => {
    for (const file of ['0300_settings_masterdata.sql', '0301_masterdata_fix.sql']) {
      const sql = readFileSync(path.join(root, 'db/migrations', file), 'utf8');
      const rows = [...sql.matchAll(/\('([a-z]+)',(?:'[a-z]+',)?'([^']+)','([^']+)','([^']+)','([^']+)'\)/g)];
      expect(rows.map((r) => r[1]).sort(), file).toEqual(['bundle', 'g', 'kg', 'm', 'mm', 'pcs', 't']);
      for (const r of rows) expect(new Set(r.slice(2)).size, `${file} ${r[1]}`).toBe(4);
    }
  });
});

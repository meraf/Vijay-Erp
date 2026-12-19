import { describe, expect, it } from 'vitest';
import { itemCreateSchema, itemPatchSchema, partyCreateSchema } from './lib/schemas';
import {
  canCommit, emptyItemForm, emptyPartyForm, itemPatch, itemPayload, itemTabFilter, itemToForm, partyPatch, partyPayload, partyToForm, partyTabFilter,
  previewCapped, problemRows, specFieldsFor, splitPhones, unitsOfDimension, dimensionOfUnit,
} from './lib/screen-logic';
import type { ImportResult } from './server/import';
import type { ItemRecord, PartyRecord, UnitRecord } from './lib/types';

const item: ItemRecord = {
  id: '0192f000-0000-7000-8000-000000000001', code: 'TMT-12', names: { en: 'TMT 12 mm', hi: 'टीएमटी 12' }, type: 'finished_product', categoryId: null, baseUnit: 'kg',
  allowedUnits: ['kg', 't'], minStock: '500.000', batchTracked: true, notes: null, grade: 'Fe 500D', scrapGrade: null, diameterMm: '12', kgPerMetre: '0.888',
  kgPerPiece: null, standardLengthM: '12', bundlePieces: 10, isActive: true, createdAt: '', updatedAt: '',
};
const party: PartyRecord = {
  id: '0192f000-0000-7000-8000-000000000002', code: 'SUP-1', type: 'supplier', names: { en: 'Acme Scrap' }, contactPerson: 'Ravi', phones: ['+91 98765 43210'], email: null,
  address: null, taxIds: [{ label: 'GSTIN', value: '22AAAAA0000A1Z5' }], notes: null, isActive: true, createdAt: '', updatedAt: '',
};
const units: UnitRecord[] = [
  { code: 'kg', names: { en: 'Kilogram' }, dimension: 'mass', isSystem: true, factor: null },
  { code: 't', names: { en: 'Tonne' }, dimension: 'mass', isSystem: true, factor: '1000' },
  { code: 'pcs', names: { en: 'Pieces' }, dimension: 'count', isSystem: true, factor: null },
];

describe('item form <-> payload', () => {
  it('shows rebar specs only for finished products and scrap grade only for scrap', () => {
    expect(specFieldsFor('finished_product')).toEqual({ rebar: true, scrapGrade: false, grade: true });
    expect(specFieldsFor('scrap')).toEqual({ rebar: false, scrapGrade: true, grade: false });
    expect(specFieldsFor('consumable')).toEqual({ rebar: false, scrapGrade: false, grade: false });
  });
  it('clears fields the type does not use and keeps the base unit in the allowed list', () => {
    const f = { ...itemToForm(item), type: 'raw_material' as const, allowedUnits: ['t'] };
    const p = itemPayload(f);
    expect(p.diameterMm).toBeNull();
    expect(p.bundlePieces).toBeNull();
    expect(p.allowedUnits.sort()).toEqual(['kg', 't']);
  });
  it('builds a payload the shared schema accepts', () => {
    const f = { ...emptyItemForm('finished_product'), code: 'tmt-16', names: { en: 'TMT 16 mm', hi: '  ' }, diameterMm: '16', bundlePieces: '8' };
    const parsed = itemCreateSchema.safeParse(itemPayload(f));
    expect(parsed.success).toBe(true);
    if (parsed.success) { expect(parsed.data.code).toBe('TMT-16'); expect(parsed.data.names).toEqual({ en: 'TMT 16 mm' }); }
  });
  it('rejects an empty English name with a translatable code', () => {
    const parsed = itemCreateSchema.safeParse(itemPayload({ ...emptyItemForm(), code: 'X1' }));
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toBe('field_required');
  });
  it('patches only what changed and never the code', () => {
    const unchanged = itemToForm(item);
    expect(itemPatch(item, unchanged)).toEqual({});
    expect(itemPatchSchema.safeParse({}).success).toBe(false);
    const changed = { ...unchanged, code: 'OTHER', minStock: '750', notes: 'checked' };
    expect(itemPatch(item, changed)).toEqual({ minStock: '750', notes: 'checked' });
  });
  it('defaults: finished products are batch tracked, consumables count in pieces', () => {
    expect(emptyItemForm('finished_product').batchTracked).toBe(true);
    expect(emptyItemForm('consumable').baseUnit).toBe('pcs');
  });
  it('maps tabs to API filters', () => {
    expect(itemTabFilter('all')).toBeUndefined();
    expect(itemTabFilter('scrap')).toBe('scrap');
    expect(partyTabFilter('all')).toBeUndefined();
    expect(partyTabFilter('both')).toBe('both');
  });
});

describe('units', () => {
  it('offers only units of the base unit kind', () => {
    expect(dimensionOfUnit(units, 'kg')).toBe('mass');
    expect(unitsOfDimension(units, 'mass').map((u) => u.code)).toEqual(['kg', 't']);
    expect(unitsOfDimension(units, null)).toHaveLength(3);
    expect(dimensionOfUnit(units, 'zz')).toBeNull();
  });
});

describe('party form <-> payload', () => {
  it('splits phones on lines, commas and semicolons', () => {
    expect(splitPhones('+251 911 000000\n +91 98765 43210, 011 1234567;;')).toEqual(['+251 911 000000', '+91 98765 43210', '011 1234567']);
  });
  it('builds a payload the shared schema accepts and drops empty tax rows', () => {
    const f = { ...emptyPartyForm('customer'), code: 'cus-9', names: { en: 'Buyer Ltd' }, phones: '+91 98765 43210', email: 'a@b.co', taxIds: [{ label: 'TIN', value: '123' }, { label: '', value: '' }] };
    const p = partyPayload(f);
    expect(p.taxIds).toEqual([{ label: 'TIN', value: '123' }]);
    expect(partyCreateSchema.safeParse(p).success).toBe(true);
  });
  it('flags an invalid phone and e-mail', () => {
    const p = partyPayload({ ...emptyPartyForm(), code: 'S1', names: { en: 'X' }, phones: 'abc', email: 'nope' });
    const parsed = partyCreateSchema.safeParse(p);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues.map((i) => i.message).sort()).toEqual(['invalid_email', 'invalid_phone']);
  });
  it('patches only changes', () => {
    const f = partyToForm(party);
    expect(partyPatch(party, f)).toEqual({});
    expect(partyPatch(party, { ...f, address: 'Plot 4', code: 'ZZ' })).toEqual({ address: 'Plot 4' });
  });
});

describe('import wizard rules', () => {
  const result = (over: Partial<ImportResult>): ImportResult => ({
    kind: 'items', committed: false, counts: { create: 2, update: 1, unchanged: 0, error: 0 }, fileErrors: [], ignoredColumns: [],
    rows: [{ row: 2, code: 'A', action: 'create', errors: [] }, { row: 3, code: 'B', action: 'create', errors: [] }, { row: 4, code: 'C', action: 'update', errors: [] }], ...over,
  });
  it('allows the commit only for a clean, non-empty preview', () => {
    expect(canCommit(null)).toBe(false);
    expect(canCommit(result({}))).toBe(true);
    expect(canCommit(result({ counts: { create: 2, update: 0, unchanged: 0, error: 1 } }))).toBe(false);
    expect(canCommit(result({ fileErrors: [{ field: 'file', code: 'missing_column' }] }))).toBe(false);
    expect(canCommit(result({ counts: { create: 0, update: 0, unchanged: 3, error: 0 } }))).toBe(false);
    expect(canCommit(result({ committed: true }))).toBe(false);
  });
  it('finds problem rows and a capped preview', () => {
    const bad = result({ counts: { create: 1, update: 0, unchanged: 0, error: 1 }, rows: [{ row: 5, code: 'D', action: 'error', errors: [{ field: 'code', code: 'code_taken' }] }] });
    expect(problemRows(bad)).toHaveLength(1);
    expect(previewCapped(bad)).toBe(true);
    expect(previewCapped(result({}))).toBe(false);
  });
});

import { cleanNames } from '@/components/ui/TranslatableInput';
import type { Names } from './names';
import { ITEM_TYPES, type CategoryRecord, type Dimension, type ItemRecord, type ItemType, type PartyRecord, type PartyType, type UnitRecord } from './types';
import type { ImportResult } from '../server/import';

/** Pure helpers of the master data screens: form state <-> API payloads, which fields a type shows, import wizard rules. */

export interface ItemForm {
  code: string;
  names: Names;
  type: ItemType;
  categoryId: string;
  baseUnit: string;
  allowedUnits: string[];
  minStock: string;
  batchTracked: boolean;
  notes: string;
  grade: string;
  scrapGrade: string;
  diameterMm: string;
  kgPerMetre: string;
  kgPerPiece: string;
  standardLengthM: string;
  bundlePieces: string;
}

export const DEFAULT_BASE_UNIT: Record<ItemType, string> = { raw_material: 'kg', scrap: 'kg', finished_product: 'kg', consumable: 'pcs' };

export const emptyItemForm = (type: ItemType = 'raw_material'): ItemForm => ({
  code: '', names: { en: '' }, type, categoryId: '', baseUnit: DEFAULT_BASE_UNIT[type], allowedUnits: [DEFAULT_BASE_UNIT[type]], minStock: '',
  batchTracked: type === 'finished_product', notes: '', grade: '', scrapGrade: '', diameterMm: '', kgPerMetre: '', kgPerPiece: '', standardLengthM: '', bundlePieces: '',
});

export const itemToForm = (r: ItemRecord): ItemForm => ({
  code: r.code, names: { ...r.names }, type: r.type, categoryId: r.categoryId ?? '', baseUnit: r.baseUnit, allowedUnits: [...r.allowedUnits],
  minStock: r.minStock ?? '', batchTracked: r.batchTracked, notes: r.notes ?? '', grade: r.grade ?? '', scrapGrade: r.scrapGrade ?? '',
  diameterMm: r.diameterMm ?? '', kgPerMetre: r.kgPerMetre ?? '', kgPerPiece: r.kgPerPiece ?? '', standardLengthM: r.standardLengthM ?? '',
  bundlePieces: r.bundlePieces === null ? '' : String(r.bundlePieces),
});

/** Which specification fields a type shows: rebar specs only on finished products, scrap grade only on scrap. */
export const specFieldsFor = (type: ItemType) => ({
  rebar: type === 'finished_product',
  scrapGrade: type === 'scrap',
  grade: type === 'finished_product' || type === 'raw_material',
});

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

/** Full payload for the API. Fields a type does not use are sent as null so they are cleared. */
export function itemPayload(f: ItemForm) {
  const spec = specFieldsFor(f.type);
  const allowed = Array.from(new Set([f.baseUnit, ...f.allowedUnits].filter(Boolean)));
  return {
    code: f.code.trim(),
    names: cleanNames(f.names),
    type: f.type,
    categoryId: f.categoryId || null,
    baseUnit: f.baseUnit,
    allowedUnits: allowed,
    minStock: nul(f.minStock),
    batchTracked: f.batchTracked,
    notes: nul(f.notes),
    grade: spec.grade ? nul(f.grade) : null,
    scrapGrade: spec.scrapGrade ? nul(f.scrapGrade) : null,
    diameterMm: spec.rebar ? nul(f.diameterMm) : null,
    kgPerMetre: spec.rebar ? nul(f.kgPerMetre) : null,
    kgPerPiece: spec.rebar ? nul(f.kgPerPiece) : null,
    standardLengthM: spec.rebar ? nul(f.standardLengthM) : null,
    bundlePieces: spec.rebar && f.bundlePieces.trim() ? Number(f.bundlePieces) : null,
  };
}
export type ItemPayload = ReturnType<typeof itemPayload>;

/** PATCH body: only what differs from the stored row (the code never changes here). Empty when nothing changed. */
export function itemPatch(original: ItemRecord, next: ItemForm): Partial<ItemPayload> {
  const before = itemPayload(itemToForm(original));
  const after = itemPayload(next);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof ItemPayload)[]) {
    if (key === 'code') continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) out[key] = after[key];
  }
  return out as Partial<ItemPayload>;
}

/** Units that can be picked for a base/allowed list: only the item's dimension (kg and t, pcs and bundle, m). */
export const unitsOfDimension = (units: readonly UnitRecord[], dimension: Dimension | null) => (dimension ? units.filter((u) => u.dimension === dimension) : [...units]);
export const dimensionOfUnit = (units: readonly UnitRecord[], code: string): Dimension | null => units.find((u) => u.code === code)?.dimension ?? null;

export interface PartyForm { code: string; type: PartyType; names: Names; contactPerson: string; phones: string; email: string; address: string; taxIds: { label: string; value: string }[]; notes: string }
export const emptyPartyForm = (type: PartyType = 'supplier'): PartyForm => ({ code: '', type, names: { en: '' }, contactPerson: '', phones: '', email: '', address: '', taxIds: [], notes: '' });
export const partyToForm = (r: PartyRecord): PartyForm => ({
  code: r.code, type: r.type, names: { ...r.names }, contactPerson: r.contactPerson ?? '', phones: r.phones.join('\n'), email: r.email ?? '',
  address: r.address ?? '', taxIds: r.taxIds.map((t) => ({ ...t })), notes: r.notes ?? '',
});
/** One phone per line or separated by comma/semicolon. */
export const splitPhones = (text: string) => text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
export function partyPayload(f: PartyForm) {
  return {
    code: f.code.trim(), type: f.type, names: cleanNames(f.names), contactPerson: nul(f.contactPerson), phones: splitPhones(f.phones), email: nul(f.email),
    address: nul(f.address), taxIds: f.taxIds.map((t) => ({ label: t.label.trim(), value: t.value.trim() })).filter((t) => t.label || t.value), notes: nul(f.notes),
  };
}
export type PartyPayload = ReturnType<typeof partyPayload>;
export function partyPatch(original: PartyRecord, next: PartyForm): Partial<PartyPayload> {
  const before = partyPayload(partyToForm(original));
  const after = partyPayload(next);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof PartyPayload)[]) {
    if (key === 'code') continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) out[key] = after[key];
  }
  return out as Partial<PartyPayload>;
}

/** Party tabs: suppliers and customers also list parties of type `both`. */
export const partyTabFilter = (tab: 'all' | PartyType): PartyType | undefined => (tab === 'all' ? undefined : tab);
export const ITEM_TABS = ['all', ...ITEM_TYPES] as const;
export type ItemTab = (typeof ITEM_TABS)[number];
export const itemTabFilter = (tab: ItemTab): ItemType | undefined => (tab === 'all' ? undefined : tab);

/** Category names by id for tables. */
export const categoryNameMap = (cats: readonly CategoryRecord[], pick: (c: CategoryRecord) => string) => new Map(cats.map((c) => [c.id, pick(c)]));

/** Low stock row ids etc. are not needed here; import wizard helpers follow. */
export type ImportStep = 'upload' | 'preview' | 'done';
export const MAX_FILE_BYTES = 1_000_000;

/** The commit button needs a preview without file errors or bad rows and at least one create/update. */
export function canCommit(r: ImportResult | null): boolean {
  if (!r || r.committed) return false;
  return r.fileErrors.length === 0 && r.counts.error === 0 && r.counts.create + r.counts.update > 0;
}

/** True when the preview list was capped (more rows than shown). */
export const previewCapped = (r: ImportResult) => r.rows.length < r.counts.create + r.counts.update + r.counts.unchanged + r.counts.error;

/** Rows with problems first, as the server sorts them; this just filters for the "fix" view. */
export const problemRows = (r: ImportResult) => r.rows.filter((x) => x.action === 'error');

/** Reads a File as UTF-8 text; strips a BOM. Rejects oversized files before reading. */
export async function readCsvFile(file: File): Promise<{ ok: true; text: string } | { ok: false; code: 'file_too_large' | 'file_empty' }> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, code: 'file_too_large' };
  const text = (await file.text()).replace(/^\uFEFF/, '');
  return text.trim() === '' ? { ok: false, code: 'file_empty' } : { ok: true, text };
}

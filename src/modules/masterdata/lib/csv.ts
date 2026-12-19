import { csvCell } from '@/modules/audit/lib/audit-csv';
import { itemCreateSchema, issuesToErrors, partyCreateSchema } from './schemas';
import { normalizeItem, normalizeParty, orderUnits, type UnitMap } from './rules';
import { LOCALES, type CategoryRecord, type ItemData, type ItemRecord, type ItemType, type Locale, type PartyData, type PartyRecord, type PartyType, type RuleError } from './types';
import type { Names } from './names';

export const MAX_IMPORT_ROWS = 2000;
export const MAX_CSV_BYTES = 1_000_000;

export const ITEM_COLUMNS = ['code', 'name_en', 'name_hi', 'name_am', 'name_om', 'type', 'category', 'base_unit', 'allowed_units', 'min_stock', 'batch_tracked', 'grade', 'scrap_grade', 'diameter_mm', 'kg_per_metre', 'kg_per_piece', 'standard_length_m', 'bundle_pieces', 'notes', 'active'] as const;
export const PARTY_COLUMNS = ['code', 'type', 'name_en', 'name_hi', 'name_am', 'name_om', 'contact_person', 'phones', 'email', 'address', 'tax_ids', 'notes', 'active'] as const;
export type CsvKind = 'items' | 'parties';
const COLUMNS: Record<CsvKind, readonly string[]> = { items: ITEM_COLUMNS, parties: PARTY_COLUMNS };
const REQUIRED: Record<CsvKind, readonly string[]> = { items: ['code', 'name_en', 'type', 'base_unit'], parties: ['code', 'type', 'name_en'] };
export type ColumnLabels = Record<Locale, Record<string, string>>;

// ---------- reading ----------

export interface ParsedCsv { rows: string[][]; delimiter: string }

/** Neutralises what `csvCell` added so a phone like "+251..." survives a round trip. */
const unguard = (cell: string) => (/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);

/** RFC 4180 reader: BOM, quotes, doubled quotes, CRLF/LF/CR, delimiter `,` `;` or tab found on the first line. Blank lines are dropped. */
export function parseCsv(input: string): ParsedCsv {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? '';
  const count = (c: string) => firstLine.split(c).length - 1;
  const delimiter = ([',', ';', '\t'] as const).reduce((best, c) => (count(c) > count(best) ? c : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let touched = false;
  const endCell = () => { row.push(unguard(cell.trim())); cell = ''; };
  const endRow = () => {
    endCell();
    if (touched || row.some((c) => c !== '')) rows.push(row);
    row = []; touched = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') { quoted = true; touched = true; } else if (ch === delimiter) { endCell(); touched = true; }
    else if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += ch;
  }
  if (cell !== '' || row.length > 0) endRow();
  return { rows: rows.filter((r) => r.some((c) => c !== '')), delimiter };
}

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s_]+/g, ' ').trim();

export interface ColumnMap { index: Map<string, number>; missing: string[]; unknown: string[] }
/** Matches header cells to canonical column keys: the key itself or its label in any of the four languages. */
export function matchColumns(kind: CsvKind, header: readonly string[], labels: ColumnLabels): ColumnMap {
  const alias = new Map<string, string>();
  for (const col of COLUMNS[kind]) {
    alias.set(norm(col), col);
    for (const locale of LOCALES) { const l = labels[locale]?.[col]; if (l) alias.set(norm(l), col); }
  }
  const index = new Map<string, number>();
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const col = alias.get(norm(h));
    if (col && !index.has(col)) index.set(col, i); else if (h !== '') unknown.push(h);
  });
  return { index, missing: REQUIRED[kind].filter((c) => !index.has(c)), unknown };
}

export interface ImportWords { itemTypes: ReadonlyMap<string, ItemType>; partyTypes: ReadonlyMap<string, PartyType>; yes: ReadonlySet<string>; no: ReadonlySet<string> }
export interface WordMessages { itemTypes: Record<string, string>; partyTypes: Record<string, string>; yes: string; no: string }
/** Accepted spellings of enumerations: the codes plus their translated names in every language. */
export function buildWords(messages: Partial<Record<Locale, WordMessages>>): ImportWords {
  const itemTypes = new Map<string, ItemType>();
  const partyTypes = new Map<string, PartyType>();
  const yes = new Set(['yes', 'y', 'true', '1']);
  const no = new Set(['no', 'n', 'false', '0']);
  for (const t of ['raw_material', 'scrap', 'finished_product', 'consumable'] as const) itemTypes.set(norm(t), t);
  for (const t of ['supplier', 'customer', 'both'] as const) partyTypes.set(norm(t), t);
  for (const m of Object.values(messages)) {
    if (!m) continue;
    for (const [k, v] of Object.entries(m.itemTypes)) itemTypes.set(norm(v), k as ItemType);
    for (const [k, v] of Object.entries(m.partyTypes)) partyTypes.set(norm(v), k as PartyType);
    yes.add(norm(m.yes)); no.add(norm(m.no));
  }
  return { itemTypes, partyTypes, yes, no };
}

// ---------- planning ----------

export type PlanAction = 'create' | 'update' | 'unchanged' | 'error';
export interface PlanRow<D> { row: number; code: string; action: PlanAction; id?: string; data?: D; errors: RuleError[] }
export interface ImportPlan<D> {
  rows: PlanRow<D>[];
  fileErrors: RuleError[];
  counts: Record<PlanAction, number>;
  /** Columns in the file that are not part of the template (ignored). */
  ignoredColumns: string[];
}
export type OnExisting = 'update' | 'skip' | 'error';

const emptyPlan = <D>(fileErrors: RuleError[] = [], ignoredColumns: string[] = []): ImportPlan<D> => ({ rows: [], fileErrors, counts: { create: 0, update: 0, unchanged: 0, error: 0 }, ignoredColumns });
const tally = <D>(plan: ImportPlan<D>) => { for (const r of plan.rows) plan.counts[r.action] += 1; return plan; };

function bool(cell: string, words: ImportWords): boolean | 'bad' {
  const k = norm(cell);
  return words.yes.has(k) ? true : words.no.has(k) ? false : 'bad';
}
const split = (cell: string, pattern: RegExp) => cell.split(pattern).map((s) => s.trim()).filter(Boolean);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface TableCtx { labels: ColumnLabels; words: ImportWords; onExisting: OnExisting }
function openTable(kind: CsvKind, table: readonly (readonly string[])[], ctx: TableCtx) {
  if (table.length === 0) return { error: emptyPlan([{ field: 'file', code: 'file_empty' }]) };
  if (table.length - 1 > MAX_IMPORT_ROWS) return { error: emptyPlan([{ field: 'file', code: 'too_many_rows', params: { max: MAX_IMPORT_ROWS } }]) };
  const map = matchColumns(kind, table[0]!, ctx.labels);
  if (map.missing.length) return { error: emptyPlan(map.missing.map((field) => ({ field, code: 'missing_column' })), map.unknown) };
  return { map };
}

export interface ItemPlanCtx extends TableCtx {
  units: UnitMap;
  categories: readonly CategoryRecord[];
  /** Existing items by upper-case code. */
  existing: ReadonlyMap<string, ItemRecord>;
}
export interface ItemPlanData { data: ItemData; active: boolean | null }

export function planItemImport(table: readonly (readonly string[])[], ctx: ItemPlanCtx): ImportPlan<ItemPlanData> {
  const opened = openTable('items', table, ctx);
  if (!opened.map) return opened.error as ImportPlan<ItemPlanData>;
  const { index } = opened.map;
  const plan = emptyPlan<ItemPlanData>([], opened.map.unknown);
  const categoryByName = new Map<string, string>();
  for (const c of ctx.categories) for (const n of Object.values(c.names)) if (n) categoryByName.set(norm(n), c.id);
  const seen = new Map<string, number>();

  table.slice(1).forEach((cells, n) => {
    const rowNo = n + 2;
    const get = (col: string) => (index.has(col) ? (cells[index.get(col)!] ?? '').trim() : '');
    const errors: RuleError[] = [];
    const key = get('code').toUpperCase();
    if (key && seen.has(key)) errors.push({ field: 'code', code: 'duplicate_in_file', params: { row: seen.get(key) } });
    else if (key) seen.set(key, rowNo);
    const old = ctx.existing.get(key);
    if (old && ctx.onExisting === 'error') errors.push({ field: 'code', code: 'code_taken' });

    const draft: Record<string, unknown> = old ? { ...toInput(old) } : {};
    const put = (field: string, value: unknown) => { draft[field] = value; };
    if (get('code')) put('code', get('code'));
    const names: Names = { ...(old?.names ?? {}) };
    for (const l of LOCALES) if (get(`name_${l}`)) names[l] = get(`name_${l}`);
    if (Object.keys(names).length) put('names', names);
    if (get('type')) put('type', ctx.words.itemTypes.get(norm(get('type'))) ?? get('type'));
    if (get('category')) {
      const id = categoryByName.get(norm(get('category')));
      if (id) put('categoryId', id); else errors.push({ field: 'category', code: 'category_unknown' });
    }
    if (get('base_unit')) put('baseUnit', get('base_unit').toLowerCase());
    if (get('allowed_units')) put('allowedUnits', split(get('allowed_units').toLowerCase(), /[|,;\s]+/));
    if (get('batch_tracked')) { const b = bool(get('batch_tracked'), ctx.words); if (b === 'bad') errors.push({ field: 'batch_tracked', code: 'invalid_value' }); else put('batchTracked', b); }
    const direct: [string, string][] = [['min_stock', 'minStock'], ['grade', 'grade'], ['scrap_grade', 'scrapGrade'], ['diameter_mm', 'diameterMm'], ['kg_per_metre', 'kgPerMetre'], ['kg_per_piece', 'kgPerPiece'], ['standard_length_m', 'standardLengthM'], ['bundle_pieces', 'bundlePieces'], ['notes', 'notes']];
    for (const [col, field] of direct) if (get(col)) put(field, get(col));
    let active: boolean | null = null;
    if (get('active')) { const b = bool(get('active'), ctx.words); if (b === 'bad') errors.push({ field: 'active', code: 'invalid_value' }); else active = b; }

    const parsed = itemCreateSchema.safeParse(draft);
    if (!parsed.success) errors.push(...issuesToErrors(parsed.error).map((e) => ({ ...e, field: columnOf(e.field) })));
    const result = parsed.success ? normalizeItem(parsed.data, ctx.units) : null;
    if (result) errors.push(...result.errors.map((e) => ({ ...e, field: columnOf(e.field) })));

    if (errors.length || !result?.value) {
      plan.rows.push({ row: rowNo, code: key || get('code'), action: 'error', errors });
      return;
    }
    const data = result.value;
    const unchanged = old && ctx.onExisting === 'update' && sameJson(data, toData(old)) && (active === null || active === old.isActive);
    plan.rows.push({
      row: rowNo, code: data.code, id: old?.id, data: { data, active }, errors: [],
      action: old ? (ctx.onExisting === 'skip' || unchanged ? 'unchanged' : 'update') : 'create',
    });
  });
  return tally(plan);
}

const COLUMN_OF: Record<string, string> = {
  names: 'name_en', categoryId: 'category', baseUnit: 'base_unit', allowedUnits: 'allowed_units', minStock: 'min_stock', batchTracked: 'batch_tracked',
  scrapGrade: 'scrap_grade', diameterMm: 'diameter_mm', kgPerMetre: 'kg_per_metre', kgPerPiece: 'kg_per_piece', standardLengthM: 'standard_length_m',
  bundlePieces: 'bundle_pieces', contactPerson: 'contact_person', taxIds: 'tax_ids',
};
/** Error fields are reported by CSV column so the message can name the column the user sees. */
const columnOf = (field: string) => COLUMN_OF[field] ?? field;

export const toData = (r: ItemRecord): ItemData => ({
  code: r.code, names: r.names, type: r.type, categoryId: r.categoryId, baseUnit: r.baseUnit, allowedUnits: orderUnits(r.baseUnit, r.allowedUnits), minStock: r.minStock,
  batchTracked: r.batchTracked, notes: r.notes, grade: r.grade, scrapGrade: r.scrapGrade, diameterMm: r.diameterMm, kgPerMetre: r.kgPerMetre,
  kgPerPiece: r.kgPerPiece, standardLengthM: r.standardLengthM, bundlePieces: r.bundlePieces,
});
const toInput = (r: ItemRecord) => {
  const d: Record<string, unknown> = { ...toData(r) };
  for (const k of Object.keys(d)) if (d[k] === null) delete d[k];
  return d;
};

export interface PartyPlanCtx extends TableCtx { existing: ReadonlyMap<string, PartyRecord> }
export interface PartyPlanData { data: PartyData; active: boolean | null }

export function planPartyImport(table: readonly (readonly string[])[], ctx: PartyPlanCtx): ImportPlan<PartyPlanData> {
  const opened = openTable('parties', table, ctx);
  if (!opened.map) return opened.error as ImportPlan<PartyPlanData>;
  const { index } = opened.map;
  const plan = emptyPlan<PartyPlanData>([], opened.map.unknown);
  const seen = new Map<string, number>();
  table.slice(1).forEach((cells, n) => {
    const rowNo = n + 2;
    const get = (col: string) => (index.has(col) ? (cells[index.get(col)!] ?? '').trim() : '');
    const errors: RuleError[] = [];
    const key = get('code').toUpperCase();
    if (key && seen.has(key)) errors.push({ field: 'code', code: 'duplicate_in_file', params: { row: seen.get(key) } });
    else if (key) seen.set(key, rowNo);
    const old = ctx.existing.get(key);
    if (old && ctx.onExisting === 'error') errors.push({ field: 'code', code: 'code_taken' });

    const draft: Record<string, unknown> = old ? partyInput(old) : {};
    if (get('code')) draft.code = get('code');
    if (get('type')) draft.type = ctx.words.partyTypes.get(norm(get('type'))) ?? get('type');
    const names: Names = { ...(old?.names ?? {}) };
    for (const l of LOCALES) if (get(`name_${l}`)) names[l] = get(`name_${l}`);
    if (Object.keys(names).length) draft.names = names;
    if (get('contact_person')) draft.contactPerson = get('contact_person');
    if (get('phones')) draft.phones = split(get('phones'), /[|;]+/);
    if (get('email')) draft.email = get('email');
    if (get('address')) draft.address = get('address');
    if (get('notes')) draft.notes = get('notes');
    if (get('tax_ids')) {
      const pairs = split(get('tax_ids'), /\|+/).map((p) => { const i = p.indexOf(':'); return i < 0 ? { label: '', value: p } : { label: p.slice(0, i).trim(), value: p.slice(i + 1).trim() }; });
      draft.taxIds = pairs;
    }
    let active: boolean | null = null;
    if (get('active')) { const b = bool(get('active'), ctx.words); if (b === 'bad') errors.push({ field: 'active', code: 'invalid_value' }); else active = b; }

    const parsed = partyCreateSchema.safeParse(draft);
    if (!parsed.success) errors.push(...issuesToErrors(parsed.error).map((e) => ({ ...e, field: columnOf(e.field) })));
    if (errors.length || !parsed.success) { plan.rows.push({ row: rowNo, code: key || get('code'), action: 'error', errors }); return; }
    const data = normalizeParty(parsed.data);
    const unchanged = old && ctx.onExisting === 'update' && sameJson(data, partyData(old)) && (active === null || active === old.isActive);
    plan.rows.push({ row: rowNo, code: data.code, id: old?.id, data: { data, active }, errors: [], action: old ? (ctx.onExisting === 'skip' || unchanged ? 'unchanged' : 'update') : 'create' });
  });
  return tally(plan);
}

export const partyData = (r: PartyRecord): PartyData => ({
  code: r.code, type: r.type, names: r.names, contactPerson: r.contactPerson, phones: r.phones, email: r.email, address: r.address, taxIds: r.taxIds, notes: r.notes,
});
const partyInput = (r: PartyRecord) => {
  const d: Record<string, unknown> = { ...partyData(r) };
  for (const k of Object.keys(d)) if (d[k] === null) delete d[k];
  return d;
};

// ---------- writing ----------

export const csvLine = (cells: readonly unknown[]) => cells.map(csvCell).join(',') + '\r\n';
const BOM = '\uFEFF';
const headerOf = (kind: CsvKind, locale: Locale, labels: ColumnLabels) => COLUMNS[kind].map((c) => labels[locale]?.[c] ?? labels.en?.[c] ?? c);

/** Header row only, in the reader's language. Excel opens it correctly thanks to the BOM. */
export const templateCsv = (kind: CsvKind, locale: Locale, labels: ColumnLabels) => BOM + csvLine(headerOf(kind, locale, labels));

export function itemsToCsv(items: readonly ItemRecord[], locale: Locale, labels: ColumnLabels, categoryName: (id: string | null) => string): string {
  const lines = items.map((i) => csvLine([
    i.code, i.names.en ?? '', i.names.hi ?? '', i.names.am ?? '', i.names.om ?? '', i.type, categoryName(i.categoryId), i.baseUnit, i.allowedUnits.join('|'),
    i.minStock, i.batchTracked ? 'true' : 'false', i.grade, i.scrapGrade, i.diameterMm, i.kgPerMetre, i.kgPerPiece, i.standardLengthM, i.bundlePieces, i.notes, i.isActive ? 'true' : 'false',
  ]));
  return BOM + csvLine(headerOf('items', locale, labels)) + lines.join('');
}

export function partiesToCsv(parties: readonly PartyRecord[], locale: Locale, labels: ColumnLabels): string {
  const lines = parties.map((p) => csvLine([
    p.code, p.type, p.names.en ?? '', p.names.hi ?? '', p.names.am ?? '', p.names.om ?? '', p.contactPerson, p.phones.join('|'), p.email, p.address,
    p.taxIds.map((t) => `${t.label}:${t.value}`).join('|'), p.notes, p.isActive ? 'true' : 'false',
  ]));
  return BOM + csvLine(headerOf('parties', locale, labels)) + lines.join('');
}

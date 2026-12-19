import { dec, toDb } from '@/lib/decimal';
import { convertQuantity, type Unit } from './convert';
import type { ItemInput, PartyInput } from './schemas';
import type { ItemData, PartyData, RuleError, UnitRecord } from './types';

export type UnitMap = ReadonlyMap<string, UnitRecord>;
const FINISHED_ONLY = ['grade', 'diameterMm', 'kgPerMetre', 'kgPerPiece', 'standardLengthM', 'bundlePieces'] as const;

/** IS 1786 theoretical mass: d² x 0.00617 kg per metre (d in mm). */
export const theoreticalKgPerMetre = (diameterMm: string): string => dec(diameterMm).pow(2).times('0.00617').toFixed(3);

/** Base unit first, the rest alphabetical: one stored order so unchanged rows compare equal. */
export const orderUnits = (base: string, list: readonly string[]): string[] => [base, ...[...new Set(list)].filter((u) => u !== base).sort()];

const asUnit = (u: UnitRecord): Unit => ({ code: u.code, dimension: u.dimension, factor: u.factor });

/** Fills defaults and checks the rules that span fields. Never throws; returns the clean value or every problem found. */
export function normalizeItem(input: ItemInput, units: UnitMap): { value: ItemData | null; errors: RuleError[] } {
  const errors: RuleError[] = [];
  const value: ItemData = {
    code: input.code, names: input.names, type: input.type, categoryId: input.categoryId ?? null, baseUnit: input.baseUnit,
    allowedUnits: [], minStock: input.minStock ?? null, batchTracked: input.batchTracked ?? false, notes: input.notes ?? null,
    grade: input.grade ?? null, scrapGrade: input.scrapGrade ?? null, diameterMm: input.diameterMm ?? null,
    kgPerMetre: input.kgPerMetre ?? null, kgPerPiece: input.kgPerPiece ?? null, standardLengthM: input.standardLengthM ?? null,
    bundlePieces: input.bundlePieces ?? null,
  };
  if (value.type !== 'finished_product') {
    for (const f of FINISHED_ONLY) if (value[f] !== null) errors.push({ field: f, code: 'spec_only_finished' });
  }
  if (value.type !== 'scrap' && value.scrapGrade !== null) errors.push({ field: 'scrapGrade', code: 'scrap_grade_only_scrap' });
  if (value.type === 'finished_product' && value.kgPerMetre === null && value.diameterMm !== null) value.kgPerMetre = theoreticalKgPerMetre(value.diameterMm);

  const base = units.get(value.baseUnit);
  if (!base) errors.push({ field: 'baseUnit', code: 'base_unit_unknown', params: { unit: value.baseUnit } });
  value.allowedUnits = orderUnits(value.baseUnit, input.allowedUnits ?? []);
  if (value.allowedUnits.includes('bundle') && value.bundlePieces === null) errors.push({ field: 'bundlePieces', code: 'bundle_needs_pieces' });
  for (const code of value.allowedUnits.slice(1)) {
    const unit = units.get(code);
    if (!unit) { errors.push({ field: 'allowedUnits', code: 'allowed_unit_unknown', params: { unit: code } }); continue; }
    if (!base) continue;
    try {
      convertQuantity('1', asUnit(base), asUnit(unit), {
        kgPerMetre: value.kgPerMetre, kgPerPiece: value.kgPerPiece, standardLengthM: value.standardLengthM, bundlePieces: value.bundlePieces,
      });
    } catch {
      errors.push({ field: 'allowedUnits', code: 'unit_not_convertible', params: { unit: code } });
    }
  }
  // Same text the database returns, so an unchanged row compares equal.
  const fixed = (v: string | null, scale: number) => (v === null ? null : toDb(v, scale));
  value.minStock = fixed(value.minStock, 3);
  value.diameterMm = fixed(value.diameterMm, 3);
  value.standardLengthM = fixed(value.standardLengthM, 3);
  value.kgPerMetre = fixed(value.kgPerMetre, 6);
  value.kgPerPiece = fixed(value.kgPerPiece, 6);
  return { value: errors.length ? null : value, errors };
}

export function normalizeParty(input: PartyInput): PartyData {
  return {
    code: input.code, type: input.type, names: input.names, contactPerson: input.contactPerson ?? null,
    phones: [...new Set((input.phones ?? []).map((p: string) => p.replace(/\s+/g, ' ')))], email: input.email ? input.email.toLowerCase() : null,
    address: input.address ?? null, taxIds: input.taxIds ?? [], notes: input.notes ?? null,
  };
}

import type { Names } from './names';

export const LOCALES = ['en', 'hi', 'am', 'om'] as const;
export type Locale = (typeof LOCALES)[number];
export const ITEM_TYPES = ['raw_material', 'scrap', 'finished_product', 'consumable'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export const PARTY_TYPES = ['supplier', 'customer', 'both'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];
export const DIMENSIONS = ['mass', 'count', 'length'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
/** Every conversion points at the base unit of its dimension. */
export const BASE_UNIT_OF: Record<Dimension, string> = { mass: 'kg', count: 'pcs', length: 'm' };

/** A field-level problem. `code` is translated as `masterdata.errors.<code>`, `field` as `masterdata.csv.columns.<field>`. */
export interface RuleError { field: string; code: string; params?: Record<string, unknown> }

export interface ItemData {
  code: string;
  names: Names;
  type: ItemType;
  categoryId: string | null;
  baseUnit: string;
  allowedUnits: string[];
  minStock: string | null;
  batchTracked: boolean;
  notes: string | null;
  grade: string | null;
  scrapGrade: string | null;
  diameterMm: string | null;
  kgPerMetre: string | null;
  kgPerPiece: string | null;
  standardLengthM: string | null;
  bundlePieces: number | null;
}
export interface ItemRecord extends ItemData { id: string; isActive: boolean; createdAt: string; updatedAt: string }

export interface TaxId { label: string; value: string }
export interface PartyData {
  code: string;
  type: PartyType;
  names: Names;
  contactPerson: string | null;
  phones: string[];
  email: string | null;
  address: string | null;
  taxIds: TaxId[];
  notes: string | null;
}
export interface PartyRecord extends PartyData { id: string; isActive: boolean; createdAt: string; updatedAt: string }
/** What a role without `masterdata.manage` receives: no contact data. */
export type PartySlim = Pick<PartyRecord, 'id' | 'code' | 'type' | 'names' | 'isActive'>;

export interface UnitRecord { code: string; names: Names; dimension: Dimension; isSystem: boolean; factor: string | null }
export interface CategoryRecord { id: string; names: Names; isActive: boolean }

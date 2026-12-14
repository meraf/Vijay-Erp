import type { Locale } from '@/modules/print/lib/types';

export const MOVEMENT_KINDS = ['receipt', 'issue_production', 'production_output', 'dispatch', 'adjustment_in', 'adjustment_out', 'count_adjustment', 'reversal'] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];
export type PostableKind = Exclude<MovementKind, 'reversal'>;

/** Direction implied by the kind. Count adjustments carry their own direction. */
export const KIND_DIRECTION: Record<Exclude<PostableKind, 'count_adjustment'>, 1 | -1> = {
  receipt: 1, production_output: 1, adjustment_in: 1, issue_production: -1, dispatch: -1, adjustment_out: -1,
};
export const ITEM_TYPES = ['raw_material', 'scrap', 'finished_product', 'consumable'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export type NegativePolicy = 'deny' | 'warn' | 'allow';
export type LotStrategy = 'fifo' | 'explicit';
export interface InventorySettings {
  negativeStockPolicy: NegativePolicy;
  lotStrategy: LotStrategy;
  scrapRequiresWeighbridge: boolean;
  /** Decimal places shown on screens (storage is always 3). */
  quantityDecimals: 0 | 1 | 2 | 3;
}
export const DEFAULT_SETTINGS: InventorySettings = { negativeStockPolicy: 'deny', lotStrategy: 'fifo', scrapRequiresWeighbridge: true, quantityDecimals: 3 };
/** app_settings keys (scope 'global'). */
export const SETTING_KEYS = {
  negativeStockPolicy: 'inventory.negative_stock_policy',
  lotStrategy: 'inventory.lot_strategy',
  scrapRequiresWeighbridge: 'inventory.scrap_requires_weighbridge',
  quantityDecimals: 'inventory.quantity_decimals',
} as const;

/** Thrown for every business-rule failure. `code` is translated client-side as `inventory.errors.<code>`. */
export class InventoryError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'InventoryError';
  }
}

export interface StockWarning { code: 'negative_stock'; params: Record<string, string> }
export interface Actor {
  userId: string | null;
  /** Shown in the audit trail, e.g. the full name. */
  label: string;
  /** Permission check supplied by apiRoute. Absent means "no permission". */
  can?: (permission: string) => boolean;
}
export type { Locale };

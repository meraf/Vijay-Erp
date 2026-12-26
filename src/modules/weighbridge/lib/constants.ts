import { CAMERA_SLOTS, type CameraPurpose, type CameraSlotKey } from '@/modules/cameras/lib/slots';

export const TRANSACTION_TYPES = ['buy', 'sell'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const STATUSES = ['open', 'arrival_done', 'departure_done', 'closed', 'cancelled'] as const;
export type TransactionStatus = (typeof STATUSES)[number];
export const PASS_KINDS = ['arrival', 'departure'] as const;
export type PassKind = (typeof PASS_KINDS)[number];
export const PASS_NO: Record<PassKind, 1 | 2> = { arrival: 1, departure: 2 };
export const WEIGHT_SOURCES = ['ocr', 'ocr_corrected', 'manual'] as const;
export type WeightSource = (typeof WEIGHT_SOURCES)[number];
export const VERIFICATION_STATUSES = ['pending', 'verified', 'overridden'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const SLOTS = CAMERA_SLOTS;
export type Slot = CameraSlotKey;
export type Purpose = CameraPurpose;
export const VEHICLE_TYPES = ['truck', 'trailer', 'tipper', 'tractor', 'van', 'car', 'other'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_SORTS = ['last_seen', 'plate', 'visits'] as const;
export type VehicleSort = (typeof VEHICLE_SORTS)[number];
export const DRIVER_SORTS = ['last_seen', 'name'] as const;
export type DriverSort = (typeof DRIVER_SORTS)[number];
export const DRIVER_STATUSES = ['active', 'inactive', 'all'] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

/** What each direction may carry. Buying brings in raw material or scrap; selling sends out scrap, raw material or finished product. */
export const BUYABLE_ITEM_TYPES = ['raw_material', 'scrap'] as const;
export const SELLABLE_ITEM_TYPES = ['scrap', 'raw_material', 'finished_product'] as const;
/** Party types allowed per direction (a `both` party fits either). */
export const PARTY_TYPES: Record<TransactionType, string[]> = { buy: ['supplier', 'both'], sell: ['customer', 'both'] };

export const PERMISSION = {
  view: 'weighbridge.view',
  operate: 'weighbridge.operate',
  close: 'weighbridge.close',
  cancel: 'weighbridge.cancel',
  override: 'weighbridge.override',
  manualWeight: 'weighbridge.manual_weight',
  settings: 'weighbridge.settings',
} as const;

/** Lot and movement source marker, shared with the inventory ledger. */
export const SOURCE_TYPE = 'weighbridge_transaction';

export const FLAG_CODES = ['plates_disagree', 'plate_changed', 'weight_implausible', 'net_zero', 'gross_below_tare', 'missing_image', 'manual_weight', 'weight_corrected'] as const;
export type FlagCode = (typeof FLAG_CODES)[number];
/** Flags that can never be overridden: the weights themselves must be corrected. */
export const NOT_OVERRIDABLE: FlagCode[] = ['gross_below_tare'];

export interface FlagResolution { byUserId: string | null; byLabel: string; at: string; reason: string }
export interface Flag { code: FlagCode; blocking: boolean; params: Record<string, string>; resolved: FlagResolution | null }

export const EVENT_KINDS = ['opened', 'arrival_recorded', 'departure_recorded', 'pass_verified', 'weight_corrected', 'flag_overridden', 'cancelled', 'closed', 'stock_posted', 'details_changed'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const DEFAULT_PURPOSES: Record<Slot, Purpose> = { front: 'plate', rear: 'plate', middle: 'overall', fourth: 'scale_display' };

/** Thrown for every business-rule failure. `code` is translated client-side as `weighbridge.errors.<code>`. */
export class WeighbridgeError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'WeighbridgeError';
  }
}

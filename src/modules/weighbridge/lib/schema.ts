import { z } from 'zod';
import { FLAG_CODES, PASS_KINDS, SLOTS, TRANSACTION_TYPES, VEHICLE_TYPES, WEIGHT_SOURCES } from './constants';

const id = z.uuid();
const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => text(max).nullish().transform((v) => (v ? v : null));
/** Positive kilograms with at most 3 decimals, as a string. */
export const weightString = z.string().trim().regex(/^\d{1,12}(\.\d{1,3})?$/).refine((v) => Number(v) > 0);
const confirmation = z.object({
  readingId: id,
  status: z.enum(['confirmed_as_read', 'overridden', 'rejected']),
  confirmedValue: text(64).nullish(),
  originalValue: text(64).nullish(),
  reason: text(500).nullish(),
});

export const openSchema = z.object({
  id: id.optional(),
  type: z.enum(TRANSACTION_TYPES),
  partyId: id,
  itemId: id,
  stationId: id.nullish(),
  referenceNo: optional(64),
  driverId: id.nullish(),
  driverName: optional(120),
  driverPhone: optional(32),
  notes: optional(2000),
});
export type OpenValues = z.infer<typeof openSchema>;

export const imageSchema = z.object({
  slot: z.enum(SLOTS),
  evidenceId: id.nullish(),
  plateReadingId: id.nullish(),
  weightReadingId: id.nullish(),
  textReadingId: id.nullish(),
  missingReason: optional(300),
}).refine((i) => !!i.evidenceId || !!i.missingReason, { message: 'image_or_reason' });

export const passSchema = z.object({
  id: id.optional(),
  transactionId: id,
  kind: z.enum(PASS_KINDS),
  weightKg: weightString,
  weightSource: z.enum(WEIGHT_SOURCES),
  manualReason: optional(300),
  scaleReadingId: id.nullish(),
  capturedAt: z.iso.datetime({ offset: true }).optional(),
  plateFront: optional(32),
  plateRear: optional(32),
  images: z.array(imageSchema).max(4).default([]),
  /** true: the operator has confirmed what is on screen (step 3). false: record now, verify later. */
  verified: z.boolean().default(true),
  confirmations: z.array(confirmation).max(12).default([]),
});
export type PassValues = z.infer<typeof passSchema>;

export const verifySchema = z.object({
  passId: id,
  weightKg: weightString.optional(),
  weightSource: z.enum(WEIGHT_SOURCES).optional(),
  manualReason: optional(300),
  scaleReadingId: id.nullish(),
  /** Absent = keep; empty text = clear. */
  plateFront: text(32).optional(),
  plateRear: text(32).optional(),
  confirmations: z.array(confirmation).max(12).default([]),
});
export type VerifyValues = z.infer<typeof verifySchema>;

export const overrideSchema = z.object({
  transactionId: id,
  codes: z.array(z.enum(FLAG_CODES)).max(FLAG_CODES.length).optional(),
  reason: text(500).min(3),
});
export type OverrideValues = z.infer<typeof overrideSchema>;

export const cancelSchema = z.object({ transactionId: id, reason: text(500).min(3) });

export const closeSchema = z.object({
  transactionId: id,
  allocations: z.array(z.object({ batchId: id.nullish(), itemId: id.optional(), weightKg: weightString })).max(200).optional(),
  notes: optional(2000),
});
export type CloseValues = z.infer<typeof closeSchema>;

export const detailsSchema = z.object({
  transactionId: id,
  referenceNo: optional(64),
  driverId: id.nullish(),
  driverName: optional(120),
  driverPhone: optional(32),
  notes: optional(2000),
});

export const vehicleSchema = z.object({
  /** Set when editing a registry row: the plate can then be corrected while no visit uses the vehicle. */
  id: id.optional(),
  /** Set by "Add vehicle": refuse a plate that is already registered instead of overwriting it. */
  createOnly: z.boolean().default(false),
  plate: text(32).min(2),
  vehicleType: z.enum(VEHICLE_TYPES).nullish(),
  defaultPartyId: id.nullish(),
  notes: optional(1000),
});
export const driverSchema = z.object({ id: id.optional(), name: text(120).min(1), phone: optional(32), idNote: optional(120), isActive: z.boolean().default(true) });

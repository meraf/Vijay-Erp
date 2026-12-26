import { dec } from '@/lib/decimal';

export const PERIODS = ['day', 'month'] as const;
export type Period = (typeof PERIODS)[number];

/** How many visits one combined PDF or ZIP may hold: rendering them must fit in one request. */
export const BULK_LIMIT = 25;

/** Exceptions the report can list: the findings stored on a weighing, plus what is not a flag. */
export const EXCEPTION_KINDS = ['plates_disagree', 'plate_changed', 'weight_implausible', 'net_zero', 'gross_below_tare', 'manual_weight', 'weight_corrected', 'camera_failure', 'reading_corrected', 'cancelled'] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];

/** A share as a percentage with one decimal. Null when there is nothing to take a share of. */
export const percent = (part: number, whole: number): string | null => (whole > 0 ? dec(String(part)).times(dec('100')).div(dec(String(whole))).toFixed(1) : null);

/** Exact kilograms to tonnes. */
export const tonnes = (kg: string | null): string | null => (kg === null ? null : dec(kg).div(dec('1000')).toFixed(6));

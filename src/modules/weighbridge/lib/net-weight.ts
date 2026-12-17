import { dec, sub, toDb } from '@/lib/decimal';
import type { TransactionType } from './constants';

export interface PassWeights { arrivalKg: string; departureKg: string }
export interface GrossTareNet { grossKg: string; tareKg: string; netKg: string }
/** Where the gross (loaded) and tare (empty) weights are read. Buying: the truck arrives loaded. Selling: it leaves loaded. */
export const WEIGHT_ROLES: Record<TransactionType, { gross: 'arrival' | 'departure'; tare: 'arrival' | 'departure' }> = {
  buy: { gross: 'arrival', tare: 'departure' },
  sell: { gross: 'departure', tare: 'arrival' },
};

/**
 * Buying: net = gross at arrival (loaded) - tare at departure (empty).
 * Selling: net = gross at departure (loaded) - tare at arrival (empty).
 * All maths in decimal; results have 3 places. A negative net is returned as is so the caller can flag it.
 */
export function netWeight(type: TransactionType, { arrivalKg, departureKg }: PassWeights): GrossTareNet {
  const roles = WEIGHT_ROLES[type];
  const at = { arrival: arrivalKg, departure: departureKg };
  const grossKg = toDb(dec(at[roles.gross]));
  const tareKg = toDb(dec(at[roles.tare]));
  return { grossKg, tareKg, netKg: toDb(sub(grossKg, tareKg)) };
}

/** Text parts for the review screen: "gross (arrival) - tare (departure) = net". */
export function formulaOf(type: TransactionType, weights: PassWeights) {
  const r = WEIGHT_ROLES[type];
  return { ...netWeight(type, weights), grossFrom: r.gross, tareFrom: r.tare };
}

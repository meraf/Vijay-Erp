import { Decimal } from 'decimal.js';
import { platesAgree } from './plate';

/** `code` is translated on the client. */
export type Check = { ok: true } | { ok: false; code: string; params?: Record<string, string> };

const parse = (v: string) => (/^-?\d+(\.\d+)?$/.test(v.trim()) ? new Decimal(v.trim()) : null);

export const checkPlatesAgree = (front: string, rear: string, threshold: number): Check =>
  platesAgree(front, rear, threshold) ? { ok: true } : { ok: false, code: 'plates_disagree', params: { front, rear } };

export function checkWeightPlausible(weightKg: string, { min, max }: { min: string; max: string }): Check {
  const w = parse(weightKg);
  if (!w) return { ok: false, code: 'weight_invalid' };
  return w.gte(min) && w.lte(max) ? { ok: true } : { ok: false, code: 'weight_implausible', params: { min, max } };
}

export function checkNetWeight(net: string): Check {
  const n = parse(net);
  if (!n) return { ok: false, code: 'weight_invalid' };
  if (n.isZero()) return { ok: false, code: 'net_zero' };
  return n.isNegative() ? { ok: false, code: 'net_negative' } : { ok: true };
}

export function needsVerification(
  reading: { kind: 'plate' | 'weight' | 'text'; confidence: number; value: string | null; consistent?: boolean },
  thresholds: { plate: number; weight: number },
): boolean {
  if (!reading.value || reading.consistent === false) return true;
  if (reading.kind === 'text') return false;
  return !(reading.confidence >= thresholds[reading.kind]);
}

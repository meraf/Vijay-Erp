import { cmp } from '@/lib/decimal';
import { platesAgree } from '@/modules/ocr/lib/plate';
import { netWeight } from './net-weight';
import type { Flag, FlagCode, FlagResolution, TransactionType, WeightSource } from './constants';
import { NOT_OVERRIDABLE } from './constants';
import { plateKey } from './match';
import type { BlockCloseRules } from './settings';

export interface PassFlagInput {
  kind: 'arrival' | 'departure';
  weightKg: string;
  weightSource: WeightSource;
  manualReason?: string | null;
  plateFront: string | null;
  plateRear: string | null;
  /** Plates confirmed at arrival; used to judge the departure pass. Null on the arrival pass itself. */
  arrivalPlates: { front: string | null; rear: string | null } | null;
  /** Required slots that rely on a recorded reason instead of a picture. */
  missingSlots: string[];
  limits: { min: string; max: string };
  plateThreshold: number;
  rules: BlockCloseRules;
}

const flag = (code: FlagCode, blocking: boolean, params: Record<string, string> = {}): Flag => ({ code, blocking, params, resolved: null });

/** Flags that belong to one pass. Pure: same input, same flags. */
export function evaluatePassFlags(input: PassFlagInput): Flag[] {
  const flags: Flag[] = [];
  const { plateFront: front, plateRear: rear } = input;
  if (front && rear && !platesAgree(front, rear, input.plateThreshold)) {
    flags.push(flag('plates_disagree', input.rules.plateDisagree, { front: plateKey(front), rear: plateKey(rear) }));
  }
  if (input.kind === 'departure' && input.arrivalPlates) {
    const known = [input.arrivalPlates.front, input.arrivalPlates.rear].filter((p): p is string => !!p);
    const shown = [front, rear].filter((p): p is string => !!p);
    const same = shown.length === 0 || known.length === 0 || shown.some((s) => known.some((k) => platesAgree(s, k, input.plateThreshold)));
    if (!same) flags.push(flag('plate_changed', input.rules.plateChanged, { arrival: known.map(plateKey).join(' / '), departure: shown.map(plateKey).join(' / ') }));
  }
  if (cmp(input.weightKg, input.limits.min) < 0 || cmp(input.weightKg, input.limits.max) > 0) {
    flags.push(flag('weight_implausible', input.rules.implausible, { weightKg: input.weightKg, min: input.limits.min, max: input.limits.max }));
  }
  if (input.missingSlots.length > 0) flags.push(flag('missing_image', input.rules.missingImage, { slots: input.missingSlots.join(',') }));
  if (input.weightSource === 'manual') flags.push(flag('manual_weight', false, { reason: input.manualReason?.trim() ?? '' }));
  if (input.weightSource === 'ocr_corrected') flags.push(flag('weight_corrected', false));
  return flags;
}

/** Flags that come from the pair of weights (stored on the departure pass). */
export function evaluateNetFlags(type: TransactionType, arrivalKg: string, departureKg: string, rules: BlockCloseRules): Flag[] {
  const { grossKg, tareKg, netKg } = netWeight(type, { arrivalKg, departureKg });
  const c = cmp(netKg, '0');
  if (c === 0) return [flag('net_zero', rules.netNotPositive, { grossKg, tareKg, netKg })];
  if (c < 0) return [flag('gross_below_tare', true, { grossKg, tareKg, netKg })];
  return [];
}

export const flagKey = (f: Pick<Flag, 'code' | 'params'>) => `${f.code}|${JSON.stringify(Object.entries(f.params).sort(([a], [b]) => a.localeCompare(b)))}`;

/**
 * Fresh flags carry over an earlier override only when it was for exactly the same finding
 * (same code and same values). A changed weight or plate must be overridden again.
 */
export function mergeResolutions(fresh: Flag[], stored: Flag[]): Flag[] {
  const resolved = new Map(stored.filter((f) => f.resolved).map((f) => [flagKey(f), f.resolved!]));
  return fresh.map((f) => ({ ...f, resolved: resolved.get(flagKey(f)) ?? null }));
}

export const unresolvedBlocking = (flags: Flag[]) => flags.filter((f) => f.blocking && !f.resolved);

export function resolveFlags(flags: Flag[], resolution: FlagResolution, codes?: FlagCode[]): { flags: Flag[]; resolvedCodes: FlagCode[]; refused: FlagCode[] } {
  const resolvedCodes: FlagCode[] = [];
  const refused: FlagCode[] = [];
  const next = flags.map((f) => {
    if (!f.blocking || f.resolved || (codes && !codes.includes(f.code))) return f;
    if (NOT_OVERRIDABLE.includes(f.code)) { refused.push(f.code); return f; }
    resolvedCodes.push(f.code);
    return { ...f, resolved: resolution };
  });
  return { flags: next, resolvedCodes, refused };
}

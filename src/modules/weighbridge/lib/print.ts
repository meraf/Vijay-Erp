import { WeighbridgeError } from './constants';

export const PRINT_ENTITY = { full: 'weighbridge_transaction', arrival_slip: 'weighbridge_arrival_slip' } as const;

/** The first issue is the original. Anything after it needs the reprint right and is watermarked. */
export function printDecision(priorPrints: number, canReprint: boolean): { allowed: boolean; watermark?: 'reprint' } {
  if (priorPrints <= 0) return { allowed: true };
  return { allowed: canReprint, watermark: 'reprint' };
}

export const MAX_RANGE_DAYS = 31;
export type ScopeInput = { id?: string; report?: string; from?: string; to?: string };
export type IntegrityQuery = { kind: 'id'; id: string } | { kind: 'report'; report: string } | { kind: 'range'; from: string; to: string };

const dayNumber = (day: string) => {
  const ms = Date.parse(`${day}T00:00:00Z`);
  // Rejects dates that roll over, such as 31 February.
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw new WeighbridgeError('integrity_scope_invalid', {}, 422);
  return ms / 86_400_000;
};

/** One visit (by id or report number) or an inclusive range of days. */
export function parseIntegrityScope({ id, report, from, to }: ScopeInput): IntegrityQuery {
  if (id) return { kind: 'id', id };
  if (report?.trim()) return { kind: 'report', report: report.trim() };
  if (!from || !to) throw new WeighbridgeError('integrity_scope_invalid', {}, 422);
  const span = dayNumber(to) - dayNumber(from) + 1;
  if (span < 1) throw new WeighbridgeError('integrity_scope_invalid', {}, 422);
  if (span > MAX_RANGE_DAYS) throw new WeighbridgeError('integrity_range_too_long', { days: MAX_RANGE_DAYS }, 422);
  return { kind: 'range', from, to };
}

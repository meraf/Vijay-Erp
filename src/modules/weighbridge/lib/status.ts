import type { PassKind, TransactionStatus } from './constants';

export type Action = 'record_arrival' | 'record_departure' | 'verify' | 'override' | 'close' | 'cancel' | 'edit_details';
export const isFinal = (s: TransactionStatus) => s === 'closed' || s === 'cancelled';

const AFTER_PASS: Record<PassKind, { from: TransactionStatus; to: TransactionStatus }> = {
  arrival: { from: 'open', to: 'arrival_done' },
  departure: { from: 'arrival_done', to: 'departure_done' },
};

export type PassCheck = { ok: true; next: TransactionStatus } | { ok: false; code: 'transaction_final' | 'arrival_required' | 'pass_exists' };
/** Which pass may be recorded in which status. The second pass can never come first. */
export function checkPass(status: TransactionStatus, kind: PassKind): PassCheck {
  if (isFinal(status)) return { ok: false, code: 'transaction_final' };
  const rule = AFTER_PASS[kind];
  if (status === rule.from) return { ok: true, next: rule.to };
  if (kind === 'departure' && status === 'open') return { ok: false, code: 'arrival_required' };
  return { ok: false, code: 'pass_exists' };
}

export const canClose = (s: TransactionStatus) => s === 'departure_done';
export const canCancel = (s: TransactionStatus) => !isFinal(s);

export function allowedActions(status: TransactionStatus): Action[] {
  switch (status) {
    case 'open': return ['record_arrival', 'edit_details', 'cancel'];
    case 'arrival_done': return ['record_departure', 'verify', 'override', 'edit_details', 'cancel'];
    case 'departure_done': return ['verify', 'override', 'edit_details', 'close', 'cancel'];
    default: return [];
  }
}

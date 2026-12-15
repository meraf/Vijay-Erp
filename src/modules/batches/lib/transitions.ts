import { cmp } from '@/lib/decimal';
import type { BatchStatus } from './types';

/**
 * flow      normal progress of the work itself: anyone who may record the work can do it.
 * hold, release, reject, reopen   quality or management decisions: a person needs `batches.status_override` and must give a reason;
 *           the quality module (system source) makes them without that permission.
 * dispatch  follows what was shipped; only the system moves a batch this way.
 */
export type TransitionKind = 'flow' | 'hold' | 'release' | 'reject' | 'reopen' | 'dispatch';
export interface Transition { from: BatchStatus; to: BatchStatus; kind: TransitionKind }

const t = (from: BatchStatus, to: BatchStatus, kind: TransitionKind): Transition => ({ from, to, kind });

export const TRANSITIONS: readonly Transition[] = [
  t('draft', 'in_production', 'flow'),
  t('draft', 'rejected', 'reject'),
  t('in_production', 'awaiting_qc', 'flow'),
  t('in_production', 'on_hold', 'hold'),
  t('in_production', 'rejected', 'reject'),
  t('awaiting_qc', 'released', 'release'),
  t('awaiting_qc', 'on_hold', 'hold'),
  t('awaiting_qc', 'rejected', 'reject'),
  t('awaiting_qc', 'in_production', 'reopen'),
  t('on_hold', 'awaiting_qc', 'reopen'),
  t('on_hold', 'in_production', 'reopen'),
  t('on_hold', 'released', 'release'),
  t('on_hold', 'rejected', 'reject'),
  t('released', 'on_hold', 'hold'),
  t('released', 'rejected', 'reject'),
  t('released', 'partially_dispatched', 'dispatch'),
  t('released', 'dispatched', 'dispatch'),
  t('partially_dispatched', 'on_hold', 'hold'),
  t('partially_dispatched', 'released', 'dispatch'),
  t('partially_dispatched', 'dispatched', 'dispatch'),
  t('dispatched', 'on_hold', 'hold'),
  t('dispatched', 'partially_dispatched', 'dispatch'),
  t('dispatched', 'released', 'dispatch'),
  t('rejected', 'on_hold', 'reopen'),
];

export const findTransition = (from: BatchStatus, to: BatchStatus): Transition | undefined =>
  TRANSITIONS.find((x) => x.from === from && x.to === to);

export type TransitionRefusal = 'illegal_transition' | 'system_only' | 'override_required' | 'reason_required';
export interface TransitionCheck { source: 'user' | 'system'; canOverride: boolean; reason?: string | null }
export type TransitionResult = { ok: true; transition: Transition } | { ok: false; code: TransitionRefusal };

/** The single rule for "may this status change happen". Pure: the server applies it under a row lock. */
export function checkTransition(from: BatchStatus, to: BatchStatus, who: TransitionCheck): TransitionResult {
  const transition = findTransition(from, to);
  if (!transition) return { ok: false, code: 'illegal_transition' };
  if (who.source === 'system') return { ok: true, transition };
  if (transition.kind === 'flow') return { ok: true, transition };
  if (transition.kind === 'dispatch') return { ok: false, code: 'system_only' };
  if (!who.canOverride) return { ok: false, code: 'override_required' };
  if ((who.reason ?? '').trim().length < 3) return { ok: false, code: 'reason_required' };
  return { ok: true, transition };
}

/** Targets a person may choose from this status, for building a status menu. */
export function allowedTargets(from: BatchStatus, who: Omit<TransitionCheck, 'reason'>): BatchStatus[] {
  return TRANSITIONS.filter((x) => x.from === from && (who.source === 'system' || x.kind === 'flow' || (x.kind !== 'dispatch' && who.canOverride))).map((x) => x.to);
}

/** Status of a released batch from what has been shipped (net of reversed dispatches) and what is still in stock. */
export function deriveDispatchStatus(shipped: string, remaining: string): 'released' | 'partially_dispatched' | 'dispatched' {
  if (cmp(shipped, '0') <= 0) return 'released';
  return cmp(remaining, '0') > 0 ? 'partially_dispatched' : 'dispatched';
}

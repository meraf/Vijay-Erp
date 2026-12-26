import { dec } from '@/lib/decimal';

export interface DiffStep { key: string; amount: string; adjusts?: string }
export interface DiffLine { employeeId: string; net: string; steps: DiffStep[] }

/** Current minus previous, as a plain decimal string. */
export const delta = (current: string, previous: string, places: number) => dec(current).minus(previous).toFixed(places);

/** Adjustment steps have one-off keys, so they are compared as one group per component. */
const groupKey = (s: DiffStep) => (s.adjusts ? `adj:${s.adjusts}` : s.key);
function byKey(steps: readonly DiffStep[]) {
  const out = new Map<string, ReturnType<typeof dec>>();
  for (const s of steps) out.set(groupKey(s), (out.get(groupKey(s)) ?? dec('0')).plus(s.amount));
  return out;
}

/** Per component: this run, the previous run and the difference. Components in either run appear. */
export function compareSteps(current: readonly DiffStep[], previous: readonly DiffStep[], places: number) {
  const now = byKey(current), before = byKey(previous);
  return [...new Set([...now.keys(), ...before.keys()])].map((key) => {
    const a = now.get(key) ?? dec('0'), b = before.get(key) ?? dec('0');
    return { key, amount: a.toFixed(places), previous: b.toFixed(places), change: a.minus(b).toFixed(places) };
  });
}

/** Employees paid in the previous run who are not in this one. */
export function missingSince<T extends { employeeId: string }>(current: readonly { employeeId: string }[], previous: readonly T[]) {
  const here = new Set(current.map((l) => l.employeeId));
  return previous.filter((l) => !here.has(l.employeeId));
}

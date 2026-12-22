import { describe, expect, it } from 'vitest';
import { reviewState } from './review';

const base = { status: 'departure_done', openFlags: [], needsAllocation: true, netKg: '100', toleranceKg: '5' };
const line = (weightKg: string) => [{ batchId: 'b', itemId: 'i', weightKg }];

describe('reviewState', () => {
  it('allows closing only when the batches add up', () => {
    expect(reviewState({ ...base, lines: line('98') }).canClose).toBe(true);
    expect(reviewState({ ...base, lines: line('80') }).canClose).toBe(false);
    expect(reviewState({ ...base, lines: line('1.') }).canClose).toBe(false);
    expect(reviewState({ ...base, lines: [] }).canClose).toBe(false);
  });
  it('blocks on an open flag', () => {
    const flag = { code: 'gross_below_tare' as const, blocking: true, params: {}, resolved: null };
    const state = reviewState({ ...base, needsAllocation: false, lines: [], openFlags: [flag] });
    expect(state.canClose).toBe(false);
    expect(state.overridable).toEqual([]);
  });
});

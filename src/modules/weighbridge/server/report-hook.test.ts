import { describe, expect, it, vi } from 'vitest';
import type { Executor } from '@/modules/inventory/server/sql';
import { bestEffort } from './report-hook';

const fake = () => { const execute = vi.fn(async () => []); return { execute, tx: { execute } as unknown as Executor }; };

describe('bestEffort', () => {
  it('releases the savepoint on success', async () => {
    const f = fake();
    expect(await bestEffort(f.tx, async () => {})).toBe(true);
    expect(f.execute).toHaveBeenCalledTimes(2);
  });
  it('swallows the failure so the weighing is kept', async () => {
    const f = fake();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await bestEffort(f.tx, async () => { throw new Error('no fonts'); })).toBe(false);
    expect(f.execute).toHaveBeenCalledTimes(2);
  });
});

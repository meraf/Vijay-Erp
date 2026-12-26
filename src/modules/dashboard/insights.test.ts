import { describe, expect, it } from 'vitest';
import { insightRange } from './server/insights';

describe('insightRange', () => {
  it('defaults to 14 days', () => expect(insightRange(undefined, '2026-03-14', 'UTC')).toEqual({ from: '2026-03-01', to: '2026-03-14' }));
  it('caps at 92 days', () => expect(insightRange('2020-01-01', '2026-04-02', 'UTC')).toEqual({ from: '2026-01-01', to: '2026-04-02' }));
  it('ignores a start after the end', () => expect(insightRange('2026-05-01', '2026-03-14', 'UTC').from).toBe('2026-03-01'));
});

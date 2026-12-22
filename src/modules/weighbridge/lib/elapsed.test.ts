import { expect, it } from 'vitest';
import { elapsed } from './elapsed';

it('formats and never goes negative', () => {
  const start = '2026-01-01T00:00:00Z';
  expect(elapsed(start, Date.parse('2026-01-02T01:05:59Z'))).toBe('25:05');
  expect(elapsed(start, Date.parse('2025-12-31T23:00:00Z'))).toBe('0:00');
});

import { expect, it } from 'vitest';
import { roleLayout } from '@/modules/dashboard/lib/layouts';

it('puts attendance first for hr and quality first otherwise', () => {
  expect(roleLayout(['hr']).order[0]).toBe('attendance-present');
  expect(roleLayout(['manager']).order[0]).toBe('quality-pass-rate');
});

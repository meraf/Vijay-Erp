import { describe, expect, it } from 'vitest';
import { advanceInput } from './advance';

const ok = { employeeId: '0190a000-0000-7000-8000-000000000001', amount: '5000', perPeriod: '500.5', issuedOn: '2026-12-24' };

describe('advanceInput', () => {
  it('accepts a valid advance', () => expect(advanceInput.safeParse(ok).success).toBe(true));
  it('rejects zero, negative and over-precise amounts', () => {
    for (const amount of ['0', '-1', '1.2345']) expect(advanceInput.safeParse({ ...ok, amount }).success).toBe(false);
  });
});

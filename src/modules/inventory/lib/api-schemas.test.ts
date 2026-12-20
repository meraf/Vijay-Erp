import { describe, expect, it } from 'vitest';
import { adjustSchema, alertRuleSchema, ledgerQuery, movementsQuery, reasonCreateSchema, reasonPatchSchema, stockQuery } from './api-schemas';

const ID = '0192f2c4-7e3a-7b1c-8d4e-123456789abd';
describe('inventory API schemas', () => {
  it('coerces and defaults list queries', () => {
    expect(stockQuery.parse({ page: '2', q: '' })).toMatchObject({ page: 2, pageSize: 25, level: 'all', sort: 'code', dir: 'asc', q: undefined });
    expect(movementsQuery.parse({ kind: '', itemId: '' })).toMatchObject({ kind: undefined, itemId: undefined, dir: 'desc' });
    expect(() => stockQuery.parse({ pageSize: '500' })).toThrow();
    expect(() => ledgerQuery.parse({ from: 'not a date' })).toThrow();
  });
  it('requires reason and note on adjustments', () => {
    const base = { kind: 'adjustment_in', itemId: ID, quantity: '1' };
    expect(adjustSchema.safeParse(base).success).toBe(false);
    expect(adjustSchema.safeParse({ ...base, reasonCodeId: ID, notes: 'ab' }).success).toBe(false);
    expect(adjustSchema.safeParse({ ...base, reasonCodeId: ID, notes: 'Found in yard' }).success).toBe(true);
    expect(adjustSchema.safeParse({ ...base, kind: 'dispatch', reasonCodeId: ID, notes: 'Found in yard' }).success).toBe(false);
  });
  it('validates alert rules and reason codes', () => {
    expect(alertRuleSchema.parse({ minLevel: '50', itemId: null })).toMatchObject({ notifyRoles: [], isActive: true });
    expect(alertRuleSchema.safeParse({ minLevel: '-1' }).success).toBe(false);
    expect(reasonCreateSchema.safeParse({ code: 'Bad Code', names: { en: 'x' }, appliesTo: ['receipt'] }).success).toBe(false);
    expect(reasonCreateSchema.parse({ code: 'rust_loss', names: { en: 'Rust', hi: '' }, appliesTo: ['adjustment_out'] }).names).toEqual({ en: 'Rust' });
    expect(reasonPatchSchema.safeParse({}).success).toBe(false);
  });
});

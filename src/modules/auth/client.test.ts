import { describe, expect, it } from 'vitest';
import { allows, hasUnsentWork } from './client/permission';

const admin = { isAdmin: true, permissions: [] as string[] };
const keeper = { isAdmin: false, permissions: ['inventory.view', 'inventory.receive'] };

describe('allows (permission gate rule)', () => {
  it('hides everything from nobody and gives admin everything', () => {
    expect(allows(null, { permission: 'inventory.view' })).toBe(false);
    expect(allows(null, {})).toBe(false);
    expect(allows(admin, { permission: 'anything.at_all' })).toBe(true);
  });
  it('checks a single permission', () => {
    expect(allows(keeper, { permission: 'inventory.receive' })).toBe(true);
    expect(allows(keeper, { permission: 'inventory.adjust' })).toBe(false);
  });
  it('anyOf needs one, allOf needs every one, all rules must pass together', () => {
    expect(allows(keeper, { anyOf: ['x.y', 'inventory.view'] })).toBe(true);
    expect(allows(keeper, { anyOf: ['x.y', 'z.w'] })).toBe(false);
    expect(allows(keeper, { allOf: ['inventory.view', 'inventory.receive'] })).toBe(true);
    expect(allows(keeper, { allOf: ['inventory.view', 'inventory.adjust'] })).toBe(false);
    expect(allows(keeper, { permission: 'inventory.view', anyOf: ['x.y'] })).toBe(false);
  });
  it('an empty rule means any signed-in user', () => {
    expect(allows(keeper, {})).toBe(true);
    expect(allows(keeper, { anyOf: [] })).toBe(true);
  });
});

describe('hasUnsentWork', () => {
  it('warns only when something is waiting', () => {
    expect(hasUnsentWork({ unsent: 2 })).toBe(true);
    expect(hasUnsentWork({ unsent: 0 })).toBe(false);
    expect(hasUnsentWork(null)).toBe(false);
  });
});

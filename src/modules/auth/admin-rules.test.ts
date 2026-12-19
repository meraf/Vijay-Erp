import { describe, expect, it } from 'vitest';
import { diffPermissions, generateTemporaryPassword, groupPermissions, guardUserChange, suggestRoleKey, ungrantable } from './lib/admin-rules';
import { checkPassword } from './lib/password';

const counter = (seed = 1) => {
  let s = seed;
  return (max: number) => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s % max;
  };
};

describe('suggestRoleKey', () => {
  it('makes a slug from an English name', () => {
    expect(suggestRoleKey('Night shift lead')).toBe('night_shift_lead');
    expect(suggestRoleKey('  QC / Lab (2) ')).toBe('qc_lab_2');
  });
  it('starts with a letter and stays within 40 characters', () => {
    expect(suggestRoleKey('2nd shift')).toBe('r_2nd_shift');
    expect(suggestRoleKey('x'.repeat(80))).toHaveLength(40);
    expect(suggestRoleKey('ሚና')).toBe('');
  });
});

describe('generateTemporaryPassword', () => {
  it('has all three character classes and no look-alike characters', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const p = generateTemporaryPassword(counter(seed));
      const raw = p.replace(/-/g, '');
      expect(raw).toHaveLength(12);
      expect(raw).toMatch(/[A-Z]/);
      expect(raw).toMatch(/[a-z]/);
      expect(raw).toMatch(/[0-9]/);
      expect(raw).not.toMatch(/[0O1lI]/);
    }
  });
  it('is groups of four so it can be read aloud', () => {
    expect(generateTemporaryPassword(counter(7))).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
  });
  it('passes the password policy', () => {
    for (let seed = 1; seed <= 50; seed++) expect(checkPassword(generateTemporaryPassword(counter(seed)), { minLength: 10 })).toBeNull();
  });
  it('grows with the requested length', () => {
    expect(generateTemporaryPassword(counter(3), 16).replace(/-/g, '')).toHaveLength(16);
  });
});

describe('permission helpers', () => {
  it('diffs two grant sets', () => {
    expect(diffPermissions(['a.view', 'a.edit'], ['a.view', 'b.view'])).toEqual({ added: ['b.view'], removed: ['a.edit'] });
    expect(diffPermissions([], [])).toEqual({ added: [], removed: [] });
  });
  it('lets an administrator grant anything and others only what they hold', () => {
    expect(ungrantable({ isAdmin: true, permissions: new Set() }, ['x.y'])).toEqual([]);
    expect(ungrantable({ isAdmin: false, permissions: new Set(['users.view']) }, ['users.view', 'roles.manage'])).toEqual(['roles.manage']);
  });
  it('groups permissions in first-seen order', () => {
    const groups = groupPermissions([{ key: 'b.z', group: 'b' }, { key: 'a.y', group: 'a' }, { key: 'b.a', group: 'b' }]);
    expect(groups).toEqual([{ group: 'b', keys: ['b.a', 'b.z'] }, { group: 'a', keys: ['a.y'] }]);
  });
});

describe('guardUserChange', () => {
  const admin = { id: 'u1', isAdmin: true };
  const manager = { id: 'u2', isAdmin: false };
  const target = (over: Partial<{ id: string; roles: string[]; isActive: boolean }> = {}) => ({ id: 'u3', roles: ['store_keeper'], isActive: true, ...over });

  it('allows ordinary changes', () => {
    expect(guardUserChange({ actor: admin, target: target(), activeAdmins: 1, change: { deactivate: true } })).toBeNull();
    expect(guardUserChange({ actor: manager, target: target(), activeAdmins: 1, change: { roles: ['hr'] } })).toBeNull();
  });
  it('stops you from deactivating yourself', () => {
    expect(guardUserChange({ actor: admin, target: target({ id: 'u1', roles: ['admin'] }), activeAdmins: 2, change: { deactivate: true } })).toBe('cannot_deactivate_self');
  });
  it('stops you from removing your own administrator role', () => {
    expect(guardUserChange({ actor: admin, target: target({ id: 'u1', roles: ['admin'] }), activeAdmins: 2, change: { roles: ['manager'] } })).toBe('cannot_remove_own_admin');
  });
  it('never leaves the system without an active administrator', () => {
    expect(guardUserChange({ actor: admin, target: target({ roles: ['admin'] }), activeAdmins: 1, change: { deactivate: true } })).toBe('last_admin');
    expect(guardUserChange({ actor: admin, target: target({ roles: ['admin'] }), activeAdmins: 1, change: { roles: ['manager'] } })).toBe('last_admin');
    expect(guardUserChange({ actor: admin, target: target({ roles: ['admin'] }), activeAdmins: 2, change: { deactivate: true } })).toBeNull();
  });
  it('an already inactive administrator does not count against the last one', () => {
    expect(guardUserChange({ actor: admin, target: target({ roles: ['admin'], isActive: false }), activeAdmins: 1, change: { roles: ['manager'] } })).toBeNull();
  });
  it('only administrators touch administrators or hand out the admin role', () => {
    expect(guardUserChange({ actor: manager, target: target({ roles: ['admin'] }), activeAdmins: 2, change: {} })).toBe('admin_restricted');
    expect(guardUserChange({ actor: manager, target: target(), activeAdmins: 2, change: { roles: ['admin'] } })).toBe('admin_restricted');
  });
});

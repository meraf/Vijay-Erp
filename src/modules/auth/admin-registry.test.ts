import { describe, expect, it } from 'vitest';
import { nav } from './nav';
import { permissions, roleGrants } from './permissions';
import { ROLE_KEYS } from './lib/roles';

describe('administration screens and the permission catalogue', () => {
  const known = new Set(permissions.map((p) => p.key));
  it('every nav entry names a registered permission', () => {
    expect(nav.length).toBeGreaterThan(0);
    for (const item of nav) expect(known.has(item.permission!)).toBe(true);
  });
  it('only administration roles may open or change users and roles by default', () => {
    for (const role of ROLE_KEYS) {
      if (role === 'admin') continue;
      const grants = roleGrants[role] ?? [];
      expect(grants, `${role} must not manage users or roles`).not.toContain('users.manage');
      expect(grants, `${role} must not manage roles`).not.toContain('roles.manage');
      expect(grants, `${role} must not reset passwords`).not.toContain('users.reset_password');
    }
  });
  it('the auditor and the manager can look at users and roles', () => {
    for (const role of ['auditor', 'manager']) {
      expect(roleGrants[role]).toContain('users.view');
      expect(roleGrants[role]).toContain('roles.view');
    }
  });
});

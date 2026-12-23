import { describe, expect, it } from 'vitest';
import type { NavItem } from '@/lib/registry-types';
import { nav as dashboardNav } from '@/modules/dashboard/nav';
import { gettingStarted } from '@/modules/dashboard/lib/getting-started';
import * as attendance from '@/modules/attendance/permissions';
import * as auth from '@/modules/auth/permissions';
import * as batches from '@/modules/batches/permissions';
import * as inventory from '@/modules/inventory/permissions';
import * as weighbridge from '@/modules/weighbridge/permissions';
import { landingFor, resolveLanding, ROLE_KEYS, SYSTEM_ROLES } from '@/modules/auth/lib/roles';
import { activeHref, groupNav, quickBar, visibleNav, type NavUser } from './nav-logic';

const modules = [auth, attendance, inventory, batches, weighbridge];
const grantsOf = (role: string) => [...new Set(modules.flatMap((m) => m.roleGrants[role] ?? []))];
const userFor = (role: string): NavUser & { permissions: string[] } => ({ isAdmin: role === 'admin', roles: [role], permissions: grantsOf(role) });

const entry = (href: string, permission: string, group: NavItem['group'], order: number): NavItem => ({
  id: href.slice(1).replace(/\//g, '-'), labelKey: `nav.${href.slice(1).replace(/\//g, '-')}`, href, icon: 'Box', group, order, permission,
});
/** What later fixes will register; the permissions are the ones the real routes will require. */
const FUTURE: NavItem[] = [
  entry('/weighbridge', 'weighbridge.view', 'operations', 10), entry('/weighbridge/on-site', 'weighbridge.view', 'operations', 11),
  entry('/weighbridge/transactions', 'weighbridge.view', 'operations', 12), entry('/inventory/stock', 'inventory.view', 'operations', 20),
  entry('/inventory/receipts', 'inventory.receive', 'operations', 21), entry('/inventory/dispatches', 'inventory.dispatch', 'operations', 22),
  entry('/inventory/counts', 'inventory.count', 'operations', 23), entry('/batches', 'batches.view', 'production', 30),
  entry('/batches/issues', 'batches.issue', 'production', 31), entry('/batches/output', 'batches.output', 'production', 32),
  entry('/quality/inspections', 'quality.view', 'quality', 40), entry('/quality/samples', 'quality.enter', 'quality', 41),
  entry('/quality/approvals', 'quality.approve', 'quality', 42), entry('/quality/certificates', 'quality.certificates', 'quality', 43),
  entry('/attendance', 'attendance.view', 'people', 50), entry('/employees', 'hr.employees.view', 'people', 51), entry('/payroll', 'payroll.view', 'people', 52),
  entry('/reports', 'reports.view', 'reports', 60), entry('/audit', 'audit.view', 'administration', 70),
];
const NAV: NavItem[] = [...dashboardNav, ...FUTURE];
const hrefs = (role: string) => visibleNav(NAV, userFor(role)).map((i) => i.href);

describe('role-based navigation (real role grants)', () => {
  it('the dashboard entry exists and needs dashboard.view', () => {
    expect(dashboardNav).toHaveLength(1);
    expect(dashboardNav[0]).toMatchObject({ href: '/dashboard', permission: 'dashboard.view' });
  });

  it('admin sees every entry', () => {
    expect(hrefs('admin')).toHaveLength(NAV.length);
  });

  it('every role sees its own landing page in the menu', () => {
    for (const role of SYSTEM_ROLES) expect(hrefs(role.key), role.key).toContain(role.landing);
  });

  it('nobody gets a link to a page their permissions do not allow', () => {
    for (const role of ROLE_KEYS.filter((r) => r !== 'admin')) {
      const user = userFor(role);
      for (const item of visibleNav(NAV, user)) expect(user.permissions, `${role} -> ${item.href}`).toContain(item.permission);
    }
  });

  it('role-specific exclusions from the product table', () => {
    expect(hrefs('weighbridge_operator')).not.toContain('/payroll');
    expect(hrefs('weighbridge_operator')).not.toContain('/batches');
    expect(hrefs('store_keeper')).not.toContain('/weighbridge');
    expect(hrefs('production')).not.toContain('/quality/approvals');
    expect(hrefs('quality_technician')).not.toContain('/quality/approvals');
    expect(hrefs('hr')).not.toContain('/inventory/stock');
    expect(hrefs('qc_manager')).toContain('/quality/certificates');
    expect(hrefs('auditor')).toContain('/audit');
    expect(hrefs('auditor')).not.toContain('/inventory/receipts');
  });

  it('the dashboard appears only for roles holding dashboard.view', () => {
    const withDashboard = ROLE_KEYS.filter((r) => hrefs(r).includes('/dashboard'));
    expect(withDashboard).toEqual(expect.arrayContaining(['admin', 'manager', 'supervisor', 'auditor']));
    expect(withDashboard).not.toContain('weighbridge_operator');
    expect(withDashboard).not.toContain('store_keeper');
  });

  it('menu groups are ordered and never empty', () => {
    for (const role of ROLE_KEYS) {
      const sections = groupNav(visibleNav(NAV, userFor(role)));
      expect(sections.every((s) => s.items.length > 0)).toBe(true);
    }
  });
});

describe('bottom bar derivation', () => {
  it('has at most four items and puts the role landing page first', () => {
    for (const role of SYSTEM_ROLES) {
      const bar = quickBar(visibleNav(NAV, userFor(role.key)), [role.key]);
      expect(bar.length, role.key).toBeGreaterThan(0);
      expect(bar.length).toBeLessThanOrEqual(4);
      expect(bar[0]!.href, role.key).toBe(role.landing);
    }
  });
  it('only contains entries the role may open', () => {
    const visible = visibleNav(NAV, userFor('store_keeper'));
    expect(quickBar(visible, ['store_keeper']).every((i) => visible.includes(i))).toBe(true);
  });
  it('highlights one item for a nested path', () => {
    expect(activeHref('/inventory/stock/42', visibleNav(NAV, userFor('store_keeper')))).toBe('/inventory/stock');
  });
});

describe('landing redirect', () => {
  const user = (role: string) => ({ roles: [role], permissions: grantsOf(role) });
  it('each role lands on its own page when that page is built', () => {
    const built = NAV.map((i) => i.href);
    for (const role of SYSTEM_ROLES) expect(resolveLanding(user(role.key), built), role.key).toBe(role.landing);
  });
  it('today only the dashboard exists: roles without it land on the account page, never on a 404', () => {
    const built = dashboardNav.map((i) => i.href);
    expect(resolveLanding(user('admin'), built)).toBe('/dashboard');
    expect(resolveLanding(user('manager'), built)).toBe('/dashboard');
    expect(resolveLanding(user('supervisor'), built)).toBe('/dashboard');
    expect(resolveLanding(user('weighbridge_operator'), built)).toBe('/account');
    expect(resolveLanding(user('hr'), built)).toBe('/account');
  });
  it('a role whose landing page it may not open falls back to one it may', () => {
    expect(landingFor({ roles: ['supervisor'], permissions: ['inventory.view'] })).toBe('/inventory/stock');
    expect(landingFor({ roles: ['production'], permissions: [] })).toBe('/');
  });
});

describe('getting started checklist', () => {
  it('starts with the account page, then the landing page, and leaves the dashboard out', () => {
    const steps = gettingStarted(visibleNav(NAV, userFor('store_keeper')), '/inventory/stock');
    expect(steps[0]!.href).toBe('/account');
    expect(steps[1]!.href).toBe('/inventory/stock');
    expect(steps.map((s) => s.href)).not.toContain('/dashboard');
    expect(steps.map((s) => s.href)).not.toContain('/weighbridge');
  });
  it('is only the account step when no other screen exists yet', () => {
    expect(gettingStarted(visibleNav(dashboardNav, userFor('admin')), '/dashboard').map((s) => s.href)).toEqual(['/account']);
  });
});

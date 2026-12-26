import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as attendance from '@/modules/attendance/permissions';
import * as batches from '@/modules/batches/permissions';
import * as inventory from '@/modules/inventory/permissions';
import * as payroll from '@/modules/payroll/permissions';
import * as weighbridge from '@/modules/weighbridge/permissions';
import { landingFor, ROLE_KEYS, SYSTEM_ROLES } from './lib/roles';
import * as auth from './permissions';

const modules = [auth, attendance, inventory, batches, weighbridge];
const registered = modules.flatMap((m) => m.permissions.map((p) => p.key));
const grantsOf = (role: string) => new Set(modules.flatMap((m) => m.roleGrants[role] ?? []));
const read = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${ns}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
const READ_ONLY = /\.(view|verify|export|trace|integrity|reports)$/;

/** What the product table says each role holds. */
const REQUIRED: Record<string, string[]> = {
  supervisor: ['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.cancel', 'weighbridge.override', 'weighbridge.manual_weight',
    'inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.adjust', 'inventory.count', 'inventory.alerts',
    'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace',
    'attendance.view', 'attendance.enter', 'attendance.sheets', 'attendance.approve', 'cameras.view', 'cameras.configure', 'ocr.read', 'ocr.confirm', 'reports.view'],
  store_keeper: ['inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.count', 'batches.view', 'batches.issue', 'masterdata.view', 'print.use'],
  weighbridge_operator: ['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.manual_weight', 'ocr.read', 'ocr.confirm', 'cameras.view', 'inventory.view', 'masterdata.view', 'print.use'],
  production: ['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace', 'inventory.view', 'masterdata.view', 'print.use'],
  quality_technician: ['quality.view', 'quality.enter', 'batches.view', 'batches.trace', 'print.use'],
  qc_manager: ['quality.view', 'quality.enter', 'quality.templates', 'quality.approve', 'quality.decide', 'quality.certificates', 'quality.revoke', 'batches.view', 'batches.trace', 'batches.status_override', 'print.use'],
  hr: ['hr.employees.view', 'hr.employees.manage', 'attendance.view', 'attendance.enter', 'attendance.sheets', 'attendance.approve', 'payroll.view', 'payroll.profiles', 'payroll.advances', 'payroll.run', 'payroll.payslips', 'payroll.export', 'print.use'],
  auditor: ['audit.view', 'audit.verify', 'batches.trace', 'weighbridge.integrity', 'reports.view', 'reports.export'],
  manager: ['settings.view', 'reports.view', 'reports.export', 'dashboard.view', 'weighbridge.operate', 'inventory.adjust', 'quality.approve', 'payroll.run'],
};

describe('permission registry', () => {
  it('has no duplicate keys, and every module lists all ten roles', () => {
    expect(new Set(registered).size).toBe(registered.length);
    const nine = ROLE_KEYS.filter((r) => r !== 'admin').sort();
    for (const m of modules) expect(Object.keys(m.roleGrants).sort()).toEqual(nine);
  });
  it('only grants permissions that exist', () => {
    const known = new Set(registered);
    for (const m of modules) for (const list of Object.values(m.roleGrants)) for (const key of list) expect(known.has(key)).toBe(true);
  });
});

describe('role defaults follow the product table', () => {
  for (const role of Object.keys(REQUIRED)) {
    it(`${role} holds what it needs`, () => {
      const held = grantsOf(role);
      expect(REQUIRED[role]!.filter((k) => !held.has(k))).toEqual([]);
    });
  }
  it('gives the auditor only read permissions, and every view permission', () => {
    const held = [...grantsOf('auditor')];
    expect(held.filter((k) => !READ_ONLY.test(k))).toEqual([]);
    expect(registered.filter((k) => k.endsWith('.view') && !held.includes(k))).toEqual([]);
  });
  it('keeps backup and maintenance away from the manager, and gives the floor roles no admin powers', () => {
    const manager = grantsOf('manager');
    expect(manager.has('system.backup')).toBe(false);
    expect(manager.has('system.maintenance')).toBe(false);
    for (const role of ['store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'supervisor']) {
      for (const key of grantsOf(role)) expect(/^(users|roles|system|settings|numbering|audit)\./.test(key)).toBe(false);
    }
  });
  it('lets every role open its own landing page', () => {
    for (const role of SYSTEM_ROLES.filter((r) => r.key !== 'admin')) {
      expect(landingFor({ roles: [role.key], permissions: grantsOf(role.key) })).toBe(role.landing);
    }
  });
});

describe('translations of roles and permissions', () => {
  const flat = (o: Record<string, unknown>, p = ''): Record<string, string> =>
    Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? Object.entries(flat(v as Record<string, unknown>, `${p}${k}.`)) : [[`${p}${k}`, String(v)]])));
  for (const locale of ['en', 'hi', 'am', 'om']) {
    it(`${locale}: every permission, group and role has a label`, () => {
      const labels = flat(read(locale, 'permissions'));
      const roles = flat(read(locale, 'roles'));
      expect(registered.filter((k) => !labels[k]).sort()).toEqual([]);
      expect([...new Set(registered.map((k) => k.split('.')[0]!))].filter((g) => !labels[`groups.${g}`])).toEqual([]);
      expect(ROLE_KEYS.filter((r) => !roles[`${r}.name`] || !roles[`${r}.description`])).toEqual([]);
    });
  }
});

describe('payroll run pages and routes', () => {
  const read2 = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
  const holds = (role: string, key: string) => new Set(payroll.roleGrants[role] ?? []).has(key);
  it('guards every run page on the server', () => {
    for (const page of ['periods', 'history', 'adjustments', 'run/[periodId]']) {
      expect(read2(`src/app/[locale]/(app)/payroll/${page}/page.tsx`), page).toContain("permission: 'payroll.view'");
    }
  });
  it('asks the right permission on every run route', () => {
    const routes: [string, string[]][] = [
      ['periods', ['view', 'run', 'run']], ['runs', ['view', 'run']], ['runs/detail', ['view']], ['runs/check', ['run']], ['runs/approve', ['approve']],
      ['runs/lock', ['lock']], ['adjustments', ['view', 'adjust', 'adjust']], ['adjustments/options', ['adjust']], ['config', ['view']],
    ];
    for (const [route, needs] of routes) {
      const found = [...read2(`src/app/api/payroll/${route}/route.ts`).matchAll(/permission: 'payroll\.([a-z]+)'/g)].map((m) => m[1]);
      expect(found, route).toEqual(needs);
    }
  });
  it('keeps approval, locking and adjustments away from the person who prepares the run', () => {
    expect(holds('hr', 'payroll.run')).toBe(true);
    for (const key of ['payroll.approve', 'payroll.lock', 'payroll.adjust']) {
      expect(holds('hr', key), key).toBe(false);
      expect(holds('manager', key), key).toBe(true);
    }
    expect(payroll.roleGrants.auditor).toEqual(['payroll.view']);
    for (const role of ['supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager']) expect(payroll.roleGrants[role], role).toEqual([]);
  });
});

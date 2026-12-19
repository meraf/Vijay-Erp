import type { PermissionDef } from '@/lib/registry-types';

/** Read by scripts/build-registries.mjs. Labels live in messages/<locale>/permissions.json under the same key. */
export const permissions: PermissionDef[] = [
  { key: 'auth.sessions', group: 'auth' },
  { key: 'users.view', group: 'users' },
  { key: 'users.manage', group: 'users' },
  { key: 'users.reset_password', group: 'users' },
  { key: 'roles.view', group: 'roles' },
  { key: 'roles.manage', group: 'roles' },
  { key: 'audit.view', group: 'audit' },
  { key: 'audit.verify', group: 'audit' },
  { key: 'audit.export', group: 'audit' },
  { key: 'notifications.manage', group: 'notifications' },
  { key: 'numbering.view', group: 'numbering' },
  { key: 'numbering.manage', group: 'numbering' },
  { key: 'system.health', group: 'system' },
  { key: 'system.backup', group: 'system' },
  { key: 'system.maintenance', group: 'system' },
  { key: 'masterdata.view', group: 'masterdata' },
  { key: 'masterdata.manage', group: 'masterdata' },
  { key: 'settings.view', group: 'settings' },
  { key: 'settings.manage', group: 'settings' },
  { key: 'print.use', group: 'print' },
  { key: 'print.configure', group: 'print' },
  { key: 'reports.view', group: 'reports' },
  { key: 'reports.export', group: 'reports' },
  { key: 'dashboard.view', group: 'dashboard' },
  { key: 'cameras.view', group: 'cameras' },
  { key: 'cameras.configure', group: 'cameras' },
  { key: 'ocr.read', group: 'ocr' },
  { key: 'ocr.confirm', group: 'ocr' },
  { key: 'quality.view', group: 'quality' },
  { key: 'quality.enter', group: 'quality' },
  { key: 'quality.templates', group: 'quality' },
  { key: 'quality.approve', group: 'quality' },
  { key: 'quality.decide', group: 'quality' },
  { key: 'quality.certificates', group: 'quality' },
  { key: 'quality.revoke', group: 'quality' },
  { key: 'attendance.view', group: 'attendance' },
  { key: 'attendance.enter', group: 'attendance' },
  { key: 'attendance.sheets', group: 'attendance' },
  { key: 'attendance.approve', group: 'attendance' },
  { key: 'attendance.devices', group: 'attendance' },
  { key: 'attendance.settings', group: 'attendance' },
  { key: 'hr.view', group: 'hr' },
  { key: 'hr.manage', group: 'hr' },
  { key: 'payroll.view', group: 'payroll' },
  { key: 'payroll.profiles', group: 'payroll' },
  { key: 'payroll.advances', group: 'payroll' },
  { key: 'payroll.run', group: 'payroll' },
  { key: 'payroll.payslips', group: 'payroll' },
  { key: 'payroll.export', group: 'payroll' },
  { key: 'sync.view', group: 'sync' },
  { key: 'sync.manage', group: 'sync' },
];

const all = permissions.map((p) => p.key);
/** What a manager may not do: change users, roles, settings and numbering, run backups and maintenance, configure printing and sync. */
const MANAGER_WITHHELD = new Set([
  'auth.sessions', 'users.manage', 'users.reset_password', 'roles.manage', 'numbering.manage', 'system.backup', 'system.maintenance',
  'settings.manage', 'print.configure', 'attendance.settings', 'sync.manage',
]);
const ATTENDANCE_ALL = all.filter((k) => k.startsWith('attendance.'));
const PAYROLL_ALL = all.filter((k) => k.startsWith('payroll.'));
const QUALITY_ALL = all.filter((k) => k.startsWith('quality.'));

/** Defaults for the ten system roles (`admin` is implicit). Applied by the seed only for permissions that are new. */
export const roleGrants: Record<string, string[]> = {
  manager: all.filter((k) => !MANAGER_WITHHELD.has(k)),
  supervisor: [
    'dashboard.view', 'cameras.view', 'cameras.configure', 'ocr.read', 'ocr.confirm', 'reports.view', 'masterdata.view', 'print.use',
    'attendance.view', 'attendance.enter', 'attendance.sheets', 'attendance.approve',
  ],
  store_keeper: ['masterdata.view', 'print.use'],
  weighbridge_operator: ['ocr.read', 'ocr.confirm', 'cameras.view', 'masterdata.view', 'print.use'],
  production: ['masterdata.view', 'print.use'],
  quality_technician: ['quality.view', 'quality.enter', 'print.use'],
  qc_manager: [...QUALITY_ALL, 'print.use'],
  hr: ['hr.view', 'hr.manage', ...ATTENDANCE_ALL, ...PAYROLL_ALL, 'print.use'],
  auditor: [...all.filter((k) => k.endsWith('.view')), 'audit.verify', 'audit.export', 'reports.export'],
};

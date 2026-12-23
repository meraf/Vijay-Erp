import type { PermissionDef } from '@/lib/registry-types';

/** Read by scripts/build-registries.mjs. Labels live in messages/<locale>/permissions.json under the same key. */
export const permissions: PermissionDef[] = [
  { key: 'hr.employees.view', group: 'hr' },
  { key: 'hr.employees.manage', group: 'hr' },
  { key: 'attendance.view', group: 'attendance' },
  { key: 'attendance.enter', group: 'attendance' },
  { key: 'attendance.sheets', group: 'attendance' },
  { key: 'attendance.approve', group: 'attendance' },
  { key: 'attendance.devices', group: 'attendance' },
  { key: 'attendance.import', group: 'attendance' },
  { key: 'attendance.settings', group: 'attendance' },
];

export const roleGrants: Record<string, string[]> = {
  manager: ['hr.employees.view', 'attendance.view', 'attendance.enter', 'attendance.sheets', 'attendance.approve', 'attendance.import'],
  supervisor: ['attendance.view', 'attendance.enter', 'attendance.sheets', 'attendance.approve'],
  store_keeper: [],
  weighbridge_operator: [],
  production: [],
  quality_technician: [],
  qc_manager: [],
  hr: permissions.map((p) => p.key),
  auditor: ['hr.employees.view', 'attendance.view'],
};

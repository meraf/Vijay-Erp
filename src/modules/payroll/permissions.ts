import type { PermissionDef } from '@/lib/registry-types';

/** Read by scripts/build-registries.mjs. Labels live in messages/<locale>/permissions.json under the same key. */
const keys = ['view', 'profiles', 'advances', 'run', 'approve', 'payslips', 'export', 'bank_details'];
export const permissions: PermissionDef[] = keys.map((k) => ({ key: `payroll.${k}`, group: 'payroll' }));

const all = permissions.map((p) => p.key);
export const roleGrants: Record<string, string[]> = {
  manager: all,
  hr: all.filter((k) => k !== 'payroll.approve' && k !== 'payroll.bank_details'),
  auditor: ['payroll.view'],
  supervisor: [], store_keeper: [], weighbridge_operator: [], production: [], quality_technician: [], qc_manager: [],
};

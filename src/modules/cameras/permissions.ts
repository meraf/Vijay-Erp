export const permissions = [{ key: 'cameras.view', group: 'cameras' }, { key: 'cameras.configure', group: 'cameras' }];
const all = permissions.map((p) => p.key);
export const roleGrants: Record<string, string[]> = {
  manager: all, supervisor: all, weighbridge_operator: ['cameras.view'], store_keeper: [], production: [],
  quality_technician: [], qc_manager: [], hr: [], auditor: ['cameras.view'],
};

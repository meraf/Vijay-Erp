/** Read by scripts/build-registries.mjs. Role keys must match the roles seeded in Chapter 2. */
export const permissions = [
  { key: 'weighbridge.view', group: 'weighbridge' },
  { key: 'weighbridge.operate', group: 'weighbridge' },
  { key: 'weighbridge.close', group: 'weighbridge' },
  { key: 'weighbridge.cancel', group: 'weighbridge' },
  { key: 'weighbridge.override', group: 'weighbridge' },
  { key: 'weighbridge.manual_weight', group: 'weighbridge' },
  { key: 'weighbridge.settings', group: 'weighbridge' },
  { key: 'weighbridge.integrity', group: 'weighbridge' },
  { key: 'weighbridge.reports', group: 'weighbridge' },
  { key: 'weighbridge.reprint', group: 'weighbridge' },
];

export const roleGrants: Record<string, string[]> = {
  admin: permissions.map((p) => p.key),
  manager: permissions.map((p) => p.key),
  supervisor: ['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.cancel', 'weighbridge.override', 'weighbridge.manual_weight', 'weighbridge.reports', 'weighbridge.reprint'],
  store_keeper: ['weighbridge.view'],
  weighbridge_operator: ['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.manual_weight'],
  production: [],
  quality_technician: [],
  qc_manager: [],
  hr: [],
  auditor: ['weighbridge.view', 'weighbridge.integrity', 'weighbridge.reports'],
};

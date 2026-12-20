/** Read by scripts/build-registries.mjs. Role keys must match the system roles seeded in Chapter 2. */
export const permissions = [
  { key: 'inventory.view', group: 'inventory' },
  { key: 'inventory.receive', group: 'inventory' },
  { key: 'inventory.dispatch', group: 'inventory' },
  { key: 'inventory.adjust', group: 'inventory' },
  { key: 'inventory.count', group: 'inventory' },
  { key: 'inventory.count_approve', group: 'inventory' },
  { key: 'inventory.alerts', group: 'inventory' },
  { key: 'inventory.reverse', group: 'inventory' },
  { key: 'inventory.override_weighbridge', group: 'inventory' },
  { key: 'inventory.settings', group: 'inventory' },
];

const all = permissions.map((p) => p.key);

/**
 * Defaults per system role (admin is implicit). Roles without any stock duty get no grant.
 * `auditor` only gets read access; no write permission is ever granted to it.
 */
export const roleGrants: Record<string, string[]> = {
  admin: all,
  // Everything operational; settings and the weighbridge override stay with admin (manager keeps count approval and reversal).
  manager: all.filter((k) => k !== 'inventory.settings'),
  supervisor: ['inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.adjust', 'inventory.count', 'inventory.alerts'],
  store_keeper: ['inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.count'],
  weighbridge_operator: ['inventory.view'],
  production: ['inventory.view'],
  quality_technician: [],
  qc_manager: [],
  hr: [],
  auditor: ['inventory.view'],
};

/** Read by scripts/build-registries.mjs. Role keys must match the roles seeded in Chapter 2. */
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

export const roleGrants: Record<string, string[]> = {
  store_keeper: ['inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.count'],
  supervisor: ['inventory.view', 'inventory.receive', 'inventory.dispatch', 'inventory.adjust', 'inventory.count', 'inventory.alerts'],
  manager: permissionsKeys(),
  auditor: ['inventory.view'],
};

function permissionsKeys() {
  return permissions.map((p) => p.key);
}

/** Read by scripts/build-registries.mjs. Role keys must match the roles seeded in Chapter 2. */
export const permissions = [
  { key: 'batches.view', group: 'batches' },
  { key: 'batches.create', group: 'batches' },
  { key: 'batches.issue', group: 'batches' },
  { key: 'batches.output', group: 'batches' },
  { key: 'batches.labels', group: 'batches' },
  { key: 'batches.trace', group: 'batches' },
  { key: 'batches.status_override', group: 'batches' },
];

export const roleGrants: Record<string, string[]> = {
  store_keeper: ['batches.view', 'batches.issue'],
  supervisor: ['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace'],
  manager: permissions.map((p) => p.key),
  auditor: ['batches.view', 'batches.trace'],
};

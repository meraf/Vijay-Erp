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
  manager: permissions.map((p) => p.key),
  supervisor: ['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace'],
  store_keeper: ['batches.view', 'batches.issue'],
  weighbridge_operator: [],
  production: ['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace'],
  quality_technician: ['batches.view', 'batches.trace'],
  qc_manager: ['batches.view', 'batches.trace', 'batches.status_override'],
  hr: [],
  auditor: ['batches.view', 'batches.trace'],
};

/** Read by scripts/build-registries.mjs. Role keys must match the system roles seeded in Chapter 2. */
export const permissions = [
  { key: 'batches.view', group: 'batches' },
  { key: 'batches.create', group: 'batches' },
  { key: 'batches.issue', group: 'batches' },
  { key: 'batches.output', group: 'batches' },
  { key: 'batches.labels', group: 'batches' },
  { key: 'batches.trace', group: 'batches' },
  { key: 'batches.status_override', group: 'batches' },
];

const all = permissions.map((p) => p.key);
const production = ['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace'];

/**
 * Defaults for the ten system roles (`admin` is implicit and has no entry). Roles with no batch duty get an empty list so that
 * every role is covered explicitly. `auditor` only reads and traces; no write permission is ever granted to it.
 */
export const roleGrants: Record<string, string[]> = {
  manager: all,
  supervisor: production,
  store_keeper: ['batches.view', 'batches.issue'],
  weighbridge_operator: [],
  production,
  quality_technician: ['batches.view', 'batches.trace'],
  qc_manager: ['batches.view', 'batches.trace', 'batches.status_override'],
  hr: [],
  auditor: ['batches.view', 'batches.trace'],
};

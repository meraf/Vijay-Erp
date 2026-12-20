/** Read by scripts/build-registries.mjs. Role keys must match the system roles seeded in Chapter 2. */
export const permissions = [
  { key: 'quality.view', group: 'quality' },
  { key: 'quality.enter', group: 'quality' },
  { key: 'quality.templates', group: 'quality' },
  { key: 'quality.approve', group: 'quality' },
  { key: 'quality.decide', group: 'quality' },
  { key: 'quality.certificates', group: 'quality' },
  { key: 'quality.revoke', group: 'quality' },
];

const all = permissions.map((p) => p.key);

/**
 * Defaults for the ten system roles (`admin` is implicit and has no entry). The lab enters, the QC manager approves, decides and
 * signs; the supervisor and the other floor roles have no quality duty. `auditor` only reads.
 */
export const roleGrants: Record<string, string[]> = {
  manager: all,
  supervisor: [],
  store_keeper: [],
  weighbridge_operator: [],
  production: [],
  quality_technician: ['quality.view', 'quality.enter'],
  qc_manager: all,
  hr: [],
  auditor: ['quality.view'],
};

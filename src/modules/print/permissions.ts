/** Read by scripts/build-registries.mjs. `print.use`, `reports.view` and `reports.export` are declared by the auth module; only grants are added here. */
export const permissions = [{ key: 'system.diagnostics', group: 'system' }];

export const roleGrants: Record<string, string[]> = {
  manager: ['print.use', 'reports.view', 'reports.export', 'system.diagnostics'],
  supervisor: ['print.use', 'reports.view'],
  store_keeper: ['print.use'],
  weighbridge_operator: ['print.use'],
  production: ['print.use'],
  quality_technician: ['print.use'],
  qc_manager: ['print.use'],
  hr: ['print.use'],
  auditor: ['reports.view', 'reports.export'],
};

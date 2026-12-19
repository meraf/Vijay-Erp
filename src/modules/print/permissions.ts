/** Read by scripts/build-registries.mjs. `print.use`, `reports.view` and `reports.export` are declared by the auth module; only grants are added here. */
export const permissions = [{ key: 'system.diagnostics', group: 'system' }];

/**
 * Every role that can open a report (through its module permission) also holds `reports.view`, which shows the Reports
 * entry in the menu and the index page; each report still checks its own permission.
 */
export const roleGrants: Record<string, string[]> = {
  manager: ['print.use', 'reports.view', 'reports.export', 'system.diagnostics'],
  supervisor: ['print.use', 'reports.view'],
  store_keeper: ['print.use', 'reports.view'],
  weighbridge_operator: ['print.use', 'reports.view'],
  production: ['print.use', 'reports.view'],
  quality_technician: ['print.use', 'reports.view'],
  qc_manager: ['print.use', 'reports.view'],
  hr: ['print.use', 'reports.view'],
  auditor: ['reports.view', 'reports.export'],
};

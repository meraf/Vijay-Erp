const list = (s: string) => s.split(' ');
export const HQ_OWNED = list('users roles permissions role_permissions user_roles number_formats app_settings units unit_conversions item_categories items parties stock_reason_codes stock_alert_rules qc_parameters qc_templates qc_template_versions departments designations shifts holidays attendance_reason_codes signing_keys');
export const SHARED = list('files');
export const SITE_OWNED = list('generated_documents stock_lots stock_movements stock_balances stock_count_sessions stock_count_lines stock_alert_state report_presets production_batches batch_consumptions batch_outputs batch_bundles batch_status_events qc_inspections qc_inspection_values qc_decisions certificates stations camera_assignments camera_events evidence_images ocr_readings ocr_confirmations vehicles drivers weighbridge_transactions weighbridge_passes weighbridge_pass_images weighbridge_allocations weighbridge_events weighbridge_stock_links employees shift_assignments attendance_devices shift_sheets shift_sheet_lines attendance_punches attendance_days');
export const PAYROLL = list('pay_periods pay_rule_sets pay_rule_versions pay_components employee_pay_profiles payroll_runs payroll_run_lines advances advance_recoveries payroll_adjustments');
export const NEVER_SYNCED = list('sessions rate_limits client_mutations audit_log number_sequences notifications notification_reads sync_outbox sync_inbox_applied sync_state sync_conflicts sync_blob_queue app_logs dashboard_layouts report_favourites notification_preferences user_tours');

export type TableClass = 'hq' | 'shared' | 'site' | 'payroll' | 'never';
export function classify(table: string): TableClass | null {
  if (HQ_OWNED.includes(table)) return 'hq';
  if (SHARED.includes(table)) return 'shared';
  if (SITE_OWNED.includes(table)) return 'site';
  if (PAYROLL.includes(table)) return 'payroll';
  return NEVER_SYNCED.includes(table) ? 'never' : null;
}

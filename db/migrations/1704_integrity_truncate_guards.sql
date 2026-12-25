-- Row triggers do not fire on TRUNCATE, so the append-only and "never delete" tables could still be emptied in one statement.
-- audit_log, stock_movements, generated_documents and batch_status_events already have statement guards.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'attendance_punches', 'evidence_images', 'ocr_readings', 'ocr_confirmations', 'qc_template_versions', 'certificates',
    'weighbridge_transactions', 'weighbridge_passes', 'weighbridge_pass_images', 'weighbridge_allocations',
    'weighbridge_stock_links', 'weighbridge_events', 'vehicles', 'drivers',
    'production_batches', 'batch_consumptions', 'batch_outputs', 'batch_bundles', 'payroll_runs', 'payroll_run_lines'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION forbid_change()', t || '_no_truncate', t);
  END LOOP;
END $$;

-- The schema declares this generated key NOT NULL (it is a COALESCE and can never be null); make the table say the same.
ALTER TABLE stock_count_lines ALTER COLUMN batch_key SET NOT NULL;

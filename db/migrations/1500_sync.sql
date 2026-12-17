CREATE TABLE IF NOT EXISTS sync_outbox (
  seq bigserial PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  table_name text NOT NULL, row_id text NOT NULL, op text NOT NULL CHECK (op IN ('upsert','delete')),
  row jsonb NOT NULL, origin_site_id text, created_at timestamptz NOT NULL DEFAULT now(),
  batch_id text, acked_at timestamptz);
CREATE INDEX IF NOT EXISTS sync_outbox_pending ON sync_outbox (seq) WHERE acked_at IS NULL;
CREATE INDEX IF NOT EXISTS sync_outbox_record ON sync_outbox (table_name, row_id);
CREATE TABLE IF NOT EXISTS sync_inbox_applied (
  batch_id text NOT NULL, origin_site_id text NOT NULL, checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (origin_site_id, batch_id));
CREATE TABLE IF NOT EXISTS sync_state (
  peer text PRIMARY KEY, last_acked_seq bigint NOT NULL DEFAULT 0, last_success_at timestamptz,
  last_error text, schema_version text, paused boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS sync_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), table_name text NOT NULL, row_id text NOT NULL,
  local jsonb, remote jsonb, resolution text NOT NULL, resolved_by uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sync_blob_queue (
  file_id uuid PRIMARY KEY, attempts int NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz, last_error text);

CREATE OR REPLACE FUNCTION sync_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r jsonb; rid text; skip text[] := string_to_array(TG_ARGV[1], ',');
BEGIN
  IF current_setting('sync.applying', true) = 'on' THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN r := to_jsonb(OLD); ELSE r := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(OLD) - skip - 'updated_at') = (r - skip - 'updated_at') THEN RETURN NULL; END IF;
  END IF;
  SELECT string_agg(r ->> k.c, '|' ORDER BY k.n) INTO rid
    FROM unnest(string_to_array(TG_ARGV[0], ',')) WITH ORDINALITY AS k(c, n);
  INSERT INTO sync_outbox (table_name, row_id, op, row)
    VALUES (TG_TABLE_NAME, rid, CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END, r - skip);
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION sync_attach(t text, redacted text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
DECLARE pk text;
BEGIN
  SELECT string_agg(a.attname, ',' ORDER BY array_position(i.indkey::int2[], a.attnum)) INTO pk
    FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = to_regclass(t) AND i.indisprimary;
  IF pk IS NULL THEN RAISE EXCEPTION 'sync_attach: % is missing or has no primary key', t; END IF;
  EXECUTE format('DROP TRIGGER IF EXISTS zz_sync_capture ON %I', t);
  EXECUTE format('CREATE TRIGGER zz_sync_capture AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sync_capture(%L, %L)', t, pk, redacted);
END $$;

SELECT sync_attach(t) FROM unnest(string_to_array(
 'roles permissions role_permissions user_roles number_formats app_settings units unit_conversions item_categories items parties stock_reason_codes stock_alert_rules qc_parameters qc_templates qc_template_versions departments designations shifts holidays attendance_reason_codes '
 'files generated_documents stock_lots stock_movements stock_balances stock_count_sessions stock_count_lines stock_alert_state production_batches batch_consumptions batch_outputs batch_bundles batch_status_events qc_inspections qc_inspection_values qc_decisions certificates stations camera_assignments camera_events evidence_images ocr_readings ocr_confirmations vehicles drivers weighbridge_transactions weighbridge_passes weighbridge_pass_images weighbridge_allocations weighbridge_events weighbridge_stock_links employees shift_assignments attendance_devices shift_sheets shift_sheet_lines attendance_punches attendance_days '
 'pay_periods pay_rule_sets pay_rule_versions pay_components employee_pay_profiles payroll_runs payroll_run_lines advances advance_recoveries payroll_adjustments', ' ')) AS t;
SELECT sync_attach('users', 'failed_attempts,locked_until,last_login_at');
SELECT sync_attach('signing_keys', 'encrypted_private_key');

-- Chapter 13: attendance master data, append-only punch ledger, derived days.
CREATE TABLE IF NOT EXISTS departments (id uuid PRIMARY KEY, names jsonb NOT NULL CHECK (coalesce(names->>'en','')<>''), active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS designations (id uuid PRIMARY KEY, names jsonb NOT NULL CHECK (coalesce(names->>'en','')<>''), active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS shifts (
  id uuid PRIMARY KEY, names jsonb NOT NULL CHECK (coalesce(names->>'en','')<>''),
  start_time time NOT NULL, end_time time NOT NULL,
  crosses_midnight boolean GENERATED ALWAYS AS (end_time <= start_time) STORED,
  break_minutes int NOT NULL DEFAULT 0 CHECK (break_minutes BETWEEN 0 AND 480),
  grace_minutes int NOT NULL DEFAULT 0 CHECK (grace_minutes BETWEEN 0 AND 180),
  active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY, code text NOT NULL UNIQUE, names jsonb NOT NULL CHECK (coalesce(names->>'en','')<>''),
  department_id uuid REFERENCES departments(id), designation_id uuid REFERENCES designations(id),
  supervisor_id uuid REFERENCES employees(id), shift_id uuid REFERENCES shifts(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','terminated')),
  join_date date NOT NULL, end_date date CHECK (end_date >= join_date), phone text,
  pay_type text NOT NULL DEFAULT 'monthly' CHECK (pay_type IN ('hourly','daily','monthly')),
  device_pin text UNIQUE, biometric_consent boolean NOT NULL DEFAULT false,
  photo_file_id uuid REFERENCES files(id), notes text);
CREATE TABLE IF NOT EXISTS shift_assignments (
  id uuid PRIMARY KEY, employee_id uuid NOT NULL REFERENCES employees(id), shift_id uuid NOT NULL REFERENCES shifts(id),
  from_date date NOT NULL, to_date date CHECK (to_date >= from_date), UNIQUE (employee_id, from_date));
CREATE TABLE IF NOT EXISTS holidays (id uuid PRIMARY KEY, holiday_date date NOT NULL UNIQUE, names jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS attendance_reason_codes (code text PRIMARY KEY, names jsonb NOT NULL, active boolean NOT NULL DEFAULT true);
INSERT INTO attendance_reason_codes (code, names) VALUES
 ('forgot_punch','{"en":"Forgot to punch","hi":"पंच करना भूल गए","am":"ምዝገባ ተረስቷል","om":"Galmeessuu irraanfachuu"}'),
 ('device_down','{"en":"Terminal unavailable","hi":"टर्मिनल उपलब्ध नहीं था","am":"መሣሪያው አይሠራም ነበር","om":"Meeshaan hin hojjenne"}'),
 ('off_site','{"en":"Off-site duty","hi":"बाहरी ड्यूटी","am":"ከግቢ ውጭ ሥራ","om":"Hojii alaa"}'),
 ('wrong_punch','{"en":"Wrong punch","hi":"गलत पंच","am":"የተሳሳተ ምዝገባ","om":"Galmee dogoggoraa"}')
ON CONFLICT (code) DO NOTHING;
CREATE TABLE IF NOT EXISTS attendance_devices (
  id uuid PRIMARY KEY, serial text NOT NULL UNIQUE, name text NOT NULL,
  kind text NOT NULL DEFAULT 'fingerprint' CHECK (kind IN ('fingerprint','other')),
  token_hash text NOT NULL, last_seen_at timestamptz, active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS shift_sheets (
  id uuid PRIMARY KEY, department_id uuid REFERENCES departments(id), work_date date NOT NULL,
  shift_id uuid NOT NULL REFERENCES shifts(id), status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected')),
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS shift_sheet_lines (
  id uuid PRIMARY KEY, sheet_id uuid NOT NULL REFERENCES shift_sheets(id), employee_id uuid NOT NULL REFERENCES employees(id),
  exception text CHECK (exception IN ('absent','leave','late','overtime')), in_at timestamptz, out_at timestamptz, note text,
  UNIQUE (sheet_id, employee_id));
CREATE TABLE IF NOT EXISTS attendance_punches (
  id uuid PRIMARY KEY, employee_id uuid REFERENCES employees(id), device_pin text, punched_at timestamptz NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out','auto')),
  source text NOT NULL CHECK (source IN ('device','manual','shift_sheet','correction')),
  device_id uuid REFERENCES attendance_devices(id), entered_by uuid REFERENCES users(id), entered_at timestamptz NOT NULL DEFAULT now(),
  reason_code text REFERENCES attendance_reason_codes(code), note text,
  shift_sheet_line_id uuid REFERENCES shift_sheet_lines(id), corrects_id uuid REFERENCES attendance_punches(id),
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','auto_approved')),
  approved_by uuid REFERENCES users(id), approved_at timestamptz, decision_note text, raw jsonb,
  CHECK (source NOT IN ('manual','correction') OR (reason_code IS NOT NULL AND coalesce(note,'')<>'' AND entered_by IS NOT NULL)),
  CHECK (source <> 'correction' OR corrects_id IS NOT NULL),
  CHECK (source = 'device' OR approval_status <> 'auto_approved'),
  CHECK (approval_status <> 'approved' OR approved_by IS NOT NULL),
  CHECK (employee_id IS NOT NULL OR (source = 'device' AND device_pin IS NOT NULL)));
CREATE UNIQUE INDEX IF NOT EXISTS punches_device_once ON attendance_punches (device_id, device_pin, punched_at) WHERE source='device';
CREATE INDEX IF NOT EXISTS punches_employee_time ON attendance_punches (employee_id, punched_at);
CREATE OR REPLACE FUNCTION attendance_punch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mutable text[] := ARRAY['approval_status','approved_by','approved_at','decision_note','employee_id'];
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'punch_ledger_append_only'; END IF;
  IF (to_jsonb(NEW) - mutable) <> (to_jsonb(OLD) - mutable)
     OR (OLD.employee_id IS NOT NULL AND NEW.employee_id IS DISTINCT FROM OLD.employee_id)
     OR (OLD.approval_status <> 'pending' AND (NEW.approval_status, NEW.approved_by, NEW.approved_at, NEW.decision_note)
         IS DISTINCT FROM (OLD.approval_status, OLD.approved_by, OLD.approved_at, OLD.decision_note))
  THEN RAISE EXCEPTION 'punch_ledger_append_only'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS attendance_punch_guard ON attendance_punches;
CREATE TRIGGER attendance_punch_guard BEFORE UPDATE OR DELETE ON attendance_punches FOR EACH ROW EXECUTE FUNCTION attendance_punch_guard();
CREATE TABLE IF NOT EXISTS attendance_days (
  employee_id uuid NOT NULL REFERENCES employees(id), work_date date NOT NULL, first_in timestamptz, last_out timestamptz,
  worked_minutes int NOT NULL DEFAULT 0, regular_minutes int NOT NULL DEFAULT 0, overtime_minutes int NOT NULL DEFAULT 0, night_minutes int NOT NULL DEFAULT 0,
  late boolean NOT NULL DEFAULT false, early boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('present','absent','leave','holiday','weekly_off','incomplete')),
  flags jsonb NOT NULL DEFAULT '[]', verified boolean NOT NULL DEFAULT false, computed_at timestamptz NOT NULL DEFAULT now(), computed_from text NOT NULL,
  PRIMARY KEY (employee_id, work_date));

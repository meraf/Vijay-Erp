CREATE TABLE IF NOT EXISTS pay_periods (id uuid PRIMARY KEY, name text NOT NULL, from_date date NOT NULL, to_date date NOT NULL CHECK (to_date >= from_date),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','processing','approved','locked')), UNIQUE (from_date, to_date));
CREATE TABLE IF NOT EXISTS pay_rule_sets (id uuid PRIMARY KEY, names jsonb NOT NULL, active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS pay_rule_versions (id uuid PRIMARY KEY, rule_set_id uuid NOT NULL REFERENCES pay_rule_sets(id), effective_from date NOT NULL, UNIQUE (rule_set_id, effective_from));
CREATE TABLE IF NOT EXISTS pay_components (id uuid PRIMARY KEY, version_id uuid NOT NULL REFERENCES pay_rule_versions(id), key text NOT NULL, names jsonb NOT NULL,
  kind text NOT NULL CHECK (kind IN ('earning','deduction','employer_contribution','advance_recovery')),
  calculation text NOT NULL CHECK (calculation IN ('basic','hours','per_day','fixed','percent_of','slab')),
  base_ref text, rate numeric(18,6), amount numeric(18,3), min_amount numeric(18,3), max_amount numeric(18,3), slabs jsonb,
  taxable boolean NOT NULL DEFAULT true, sort int NOT NULL DEFAULT 0, UNIQUE (version_id, key));
CREATE TABLE IF NOT EXISTS employee_pay_profiles (id uuid PRIMARY KEY, employee_id uuid NOT NULL REFERENCES employees(id), effective_from date NOT NULL,
  pay_type text NOT NULL CHECK (pay_type IN ('hourly','daily','monthly')), base_rate numeric(18,3) NOT NULL CHECK (base_rate >= 0),
  component_overrides jsonb NOT NULL DEFAULT '{}', rule_set_id uuid NOT NULL REFERENCES pay_rule_sets(id), bank_details_encrypted text, UNIQUE (employee_id, effective_from));
CREATE TABLE IF NOT EXISTS payroll_runs (id uuid PRIMARY KEY, number text NOT NULL UNIQUE, period_id uuid NOT NULL REFERENCES pay_periods(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','calculated','under_review','approved','locked')),
  totals jsonb NOT NULL DEFAULT '{}', calculated_at timestamptz, approved_by uuid, locked_at timestamptz);
CREATE TABLE IF NOT EXISTS payroll_run_lines (id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES payroll_runs(id), employee_id uuid NOT NULL REFERENCES employees(id),
  attendance jsonb NOT NULL, rule_version_id uuid NOT NULL REFERENCES pay_rule_versions(id),
  gross numeric(18,3) NOT NULL, deductions numeric(18,3) NOT NULL, net numeric(18,3) NOT NULL, breakdown jsonb NOT NULL, UNIQUE (run_id, employee_id));
CREATE TABLE IF NOT EXISTS advances (id uuid PRIMARY KEY, employee_id uuid NOT NULL REFERENCES employees(id), amount numeric(18,3) NOT NULL CHECK (amount > 0),
  issued_on date NOT NULL, recovery_plan jsonb NOT NULL, balance numeric(18,3) NOT NULL CHECK (balance >= 0));
CREATE TABLE IF NOT EXISTS advance_recoveries (id uuid PRIMARY KEY, advance_id uuid NOT NULL REFERENCES advances(id), run_line_id uuid NOT NULL REFERENCES payroll_run_lines(id), amount numeric(18,3) NOT NULL CHECK (amount > 0));
CREATE TABLE IF NOT EXISTS payroll_adjustments (id uuid PRIMARY KEY, employee_id uuid NOT NULL REFERENCES employees(id), period_id uuid NOT NULL REFERENCES pay_periods(id),
  component_key text NOT NULL, amount numeric(18,3) NOT NULL, reason text NOT NULL CHECK (btrim(reason) <> ''), created_by uuid NOT NULL, approved_by uuid, adjusted_on date NOT NULL DEFAULT current_date);

CREATE OR REPLACE FUNCTION payroll_lock_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'payroll_runs' THEN
    IF OLD.status = 'locked' THEN RAISE EXCEPTION 'payroll_locked'; END IF;
  ELSIF EXISTS (SELECT 1 FROM payroll_runs WHERE status = 'locked' AND id IN (
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.run_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.run_id END)) THEN
    RAISE EXCEPTION 'payroll_locked';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payroll_runs_lock ON payroll_runs;
CREATE TRIGGER payroll_runs_lock BEFORE UPDATE OR DELETE ON payroll_runs FOR EACH ROW EXECUTE FUNCTION payroll_lock_guard();
DROP TRIGGER IF EXISTS payroll_lines_lock ON payroll_run_lines;
CREATE TRIGGER payroll_lines_lock BEFORE INSERT OR UPDATE OR DELETE ON payroll_run_lines FOR EACH ROW EXECUTE FUNCTION payroll_lock_guard();

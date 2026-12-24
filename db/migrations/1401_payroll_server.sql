ALTER TABLE pay_components ADD COLUMN IF NOT EXISTS formula text;
ALTER TABLE pay_components DROP CONSTRAINT IF EXISTS pay_components_calculation_check;
ALTER TABLE pay_components ADD CONSTRAINT pay_components_calculation_check
  CHECK (calculation IN ('basic','hours','per_day','fixed','percent_of','slab','formula'));
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS exclusions jsonb NOT NULL DEFAULT '[]';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS calculated_by uuid;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS first_approved_by uuid;

-- Same rule as 1400, but never reads OLD on INSERT or NEW on DELETE.
CREATE OR REPLACE FUNCTION payroll_lock_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids uuid[] := '{}';
BEGIN
  IF TG_TABLE_NAME = 'payroll_runs' THEN
    IF OLD.status = 'locked' THEN RAISE EXCEPTION 'payroll_locked'; END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN ids := ids || OLD.run_id; END IF;
    IF TG_OP <> 'DELETE' THEN ids := ids || NEW.run_id; END IF;
    IF EXISTS (SELECT 1 FROM payroll_runs WHERE status = 'locked' AND id = ANY(ids)) THEN
      RAISE EXCEPTION 'payroll_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

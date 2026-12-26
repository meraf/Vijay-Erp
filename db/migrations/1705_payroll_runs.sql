-- Payroll run screens: remember how a run was calculated and approved, allow one run per period,
-- and freeze the adjustments of a locked period. Safe to run twice.
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS params jsonb NOT NULL DEFAULT '{}';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS first_approved_at timestamptz;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS payroll_runs_one_per_period ON payroll_runs (period_id);

CREATE OR REPLACE FUNCTION payroll_adjustment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids uuid[] := '{}';
BEGIN
  -- Replication copies rows that were already accepted on the other side.
  IF current_setting('sync.applying', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP <> 'INSERT' THEN ids := ids || OLD.period_id; END IF;
    IF TG_OP <> 'DELETE' THEN ids := ids || NEW.period_id; END IF;
    IF EXISTS (SELECT 1 FROM pay_periods WHERE status = 'locked' AND id = ANY(ids)) THEN
      RAISE EXCEPTION 'payroll_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payroll_adjustments_lock ON payroll_adjustments;
CREATE TRIGGER payroll_adjustments_lock BEFORE INSERT OR UPDATE OR DELETE ON payroll_adjustments
  FOR EACH ROW EXECUTE FUNCTION payroll_adjustment_guard();
DROP TRIGGER IF EXISTS payroll_adjustments_no_truncate ON payroll_adjustments;
CREATE TRIGGER payroll_adjustments_no_truncate BEFORE TRUNCATE ON payroll_adjustments
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

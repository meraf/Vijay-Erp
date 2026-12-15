-- Chapter 7: production batches, consumption, output, bundles and status history.
-- Rows that explain where steel came from are never deleted (trigger below).
-- Batch numbers use the extended tokens {PRODUCT} and {SHIFT}. Only a format nobody has changed or used yet is switched over.
UPDATE number_formats
SET template = '{PREFIX}{YY}{MM}{DD}-{PRODUCT}-{SHIFT}-{SEQ:3}', reset_policy = 'daily'
WHERE key = 'batch' AND template = '{PREFIX}-{YYYY}-{SEQ:6}'
  AND NOT EXISTS (SELECT 1 FROM number_sequences s WHERE s.key = 'batch');

CREATE OR REPLACE FUNCTION batches_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'batches_forbid_delete: rows of % are kept for traceability', TG_TABLE_NAME;
END $$;

CREATE TABLE IF NOT EXISTS production_batches (
  id uuid PRIMARY KEY,
  batch_no text NOT NULL UNIQUE,
  product_item_id uuid NOT NULL REFERENCES items(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_production','awaiting_qc','on_hold','released','partially_dispatched','dispatched','rejected')),
  heat_number text,
  rolling_batch_ref text,
  shift_key text,
  line text,
  production_date date NOT NULL,
  planned_qty numeric(18,3) CHECK (planned_qty IS NULL OR planned_qty > 0),
  produced_qty_base numeric(18,3) NOT NULL DEFAULT 0 CHECK (produced_qty_base >= 0),
  pieces integer NOT NULL DEFAULT 0 CHECK (pieces >= 0),
  custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(custom_fields) = 'object'),
  notes text,
  labels_printed integer NOT NULL DEFAULT 0 CHECK (labels_printed >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  client_mutation_id uuid UNIQUE);
CREATE INDEX IF NOT EXISTS production_batches_status ON production_batches (status, production_date DESC);
CREATE INDEX IF NOT EXISTS production_batches_product ON production_batches (product_item_id, production_date DESC);
CREATE INDEX IF NOT EXISTS production_batches_date ON production_batches (production_date DESC, batch_no);
CREATE INDEX IF NOT EXISTS production_batches_heat ON production_batches (heat_number) WHERE heat_number IS NOT NULL;
DROP TRIGGER IF EXISTS production_batches_updated ON production_batches;
CREATE TRIGGER production_batches_updated BEFORE UPDATE ON production_batches FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS production_batches_keep ON production_batches;
CREATE TRIGGER production_batches_keep BEFORE DELETE ON production_batches FOR EACH ROW EXECUTE FUNCTION batches_forbid_delete();

-- One row per issued movement (an issue that spans lots is one movement, so one row, per lot).
CREATE TABLE IF NOT EXISTS batch_consumptions (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  lot_id uuid NOT NULL REFERENCES stock_lots(id),
  item_id uuid NOT NULL REFERENCES items(id),
  stock_movement_id uuid NOT NULL UNIQUE REFERENCES stock_movements(id),
  qty_base numeric(18,3) NOT NULL CHECK (qty_base > 0),
  qty_kg numeric(18,3) CHECK (qty_kg IS NULL OR qty_kg > 0),
  source_type text,
  source_id text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  reversal_movement_id uuid REFERENCES stock_movements(id),
  reverse_reason text,
  reversed_by uuid REFERENCES users(id),
  CHECK ((reversed_at IS NULL) = (reversal_movement_id IS NULL) AND (reversed_at IS NULL) = (reverse_reason IS NULL)));
CREATE INDEX IF NOT EXISTS batch_consumptions_batch ON batch_consumptions (batch_id, created_at);
CREATE INDEX IF NOT EXISTS batch_consumptions_lot ON batch_consumptions (lot_id);
CREATE INDEX IF NOT EXISTS batch_consumptions_item ON batch_consumptions (item_id);
CREATE INDEX IF NOT EXISTS batch_consumptions_source ON batch_consumptions (source_type, source_id) WHERE source_type IS NOT NULL;
DROP TRIGGER IF EXISTS batch_consumptions_keep ON batch_consumptions;
CREATE TRIGGER batch_consumptions_keep BEFORE DELETE ON batch_consumptions FOR EACH ROW EXECUTE FUNCTION batches_forbid_delete();

-- One row per "record output" action; its bundles hang off it so a correction can void them together.
CREATE TABLE IF NOT EXISTS batch_outputs (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  stock_movement_id uuid NOT NULL UNIQUE REFERENCES stock_movements(id),
  qty_base numeric(18,3) NOT NULL CHECK (qty_base > 0),
  weight_kg numeric(18,3) NOT NULL CHECK (weight_kg > 0),
  pieces integer NOT NULL CHECK (pieces >= 0),
  output_date date NOT NULL,
  shift_key text,
  notes text,
  recorded_by uuid REFERENCES users(id),
  recorded_at timestamptz NOT NULL,
  reversed_at timestamptz,
  reversal_movement_id uuid REFERENCES stock_movements(id),
  reverse_reason text,
  reversed_by uuid REFERENCES users(id),
  client_mutation_id uuid UNIQUE,
  CHECK ((reversed_at IS NULL) = (reversal_movement_id IS NULL) AND (reversed_at IS NULL) = (reverse_reason IS NULL)));
CREATE INDEX IF NOT EXISTS batch_outputs_batch ON batch_outputs (batch_id, recorded_at);
CREATE INDEX IF NOT EXISTS batch_outputs_date ON batch_outputs (output_date, shift_key) WHERE reversed_at IS NULL;
DROP TRIGGER IF EXISTS batch_outputs_keep ON batch_outputs;
CREATE TRIGGER batch_outputs_keep BEFORE DELETE ON batch_outputs FOR EACH ROW EXECUTE FUNCTION batches_forbid_delete();

CREATE TABLE IF NOT EXISTS batch_bundles (
  id uuid PRIMARY KEY,
  bundle_no text NOT NULL UNIQUE,
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  output_id uuid NOT NULL REFERENCES batch_outputs(id),
  pieces integer NOT NULL CHECK (pieces > 0),
  weight_kg numeric(18,3) NOT NULL CHECK (weight_kg > 0),
  length_m numeric(8,3) CHECK (length_m IS NULL OR length_m > 0),
  label_printed_count integer NOT NULL DEFAULT 0 CHECK (label_printed_count >= 0),
  voided_at timestamptz,
  void_reason text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((voided_at IS NULL) = (void_reason IS NULL)));
CREATE INDEX IF NOT EXISTS batch_bundles_batch ON batch_bundles (batch_id, bundle_no);
CREATE INDEX IF NOT EXISTS batch_bundles_output ON batch_bundles (output_id);
DROP TRIGGER IF EXISTS batch_bundles_keep ON batch_bundles;
CREATE TRIGGER batch_bundles_keep BEFORE DELETE ON batch_bundles FOR EACH ROW EXECUTE FUNCTION batches_forbid_delete();

-- Append-only history of every status change, with who and why.
CREATE TABLE IF NOT EXISTS batch_status_events (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  from_status text CHECK (from_status IN ('draft','in_production','awaiting_qc','on_hold','released','partially_dispatched','dispatched','rejected')),
  to_status text NOT NULL CHECK (to_status IN ('draft','in_production','awaiting_qc','on_hold','released','partially_dispatched','dispatched','rejected')),
  reason text,
  ref text,
  source text NOT NULL CHECK (source IN ('user','system')),
  actor_user_id uuid REFERENCES users(id),
  actor_label text NOT NULL,
  at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS batch_status_events_batch ON batch_status_events (batch_id, at, id);
DROP TRIGGER IF EXISTS batch_status_events_immutable ON batch_status_events;
CREATE TRIGGER batch_status_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON batch_status_events
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- stock_movements.batch_id gets its foreign key. New rows are checked at once; existing rows are verified
-- before the constraint is validated, so a stray batch id stops the migration with a clear message instead of being altered.
DO $$
DECLARE orphans bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_batch_fk') THEN
    ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_batch_fk
      FOREIGN KEY (batch_id) REFERENCES production_batches(id) NOT VALID;
    SELECT count(*) INTO orphans FROM stock_movements m
      WHERE m.batch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM production_batches b WHERE b.id = m.batch_id);
    IF orphans > 0 THEN
      RAISE EXCEPTION 'stock_movements has % rows whose batch_id matches no production batch; fix them before running migration 0700', orphans;
    END IF;
    ALTER TABLE stock_movements VALIDATE CONSTRAINT stock_movements_batch_fk;
  END IF;
END $$;

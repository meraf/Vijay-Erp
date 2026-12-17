-- Chapter 11: weighbridge transactions, passes, evidence links, allocations, events.
-- Human report numbers come from number format 'weighbridge_report' (migration 0201).
CREATE TABLE IF NOT EXISTS vehicles (
  id uuid PRIMARY KEY,
  plate_normalized text NOT NULL UNIQUE CHECK (plate_normalized ~ '^[A-Z0-9]{2,20}$'),
  plate_display text NOT NULL CHECK (btrim(plate_display) <> ''),
  vehicle_type text CHECK (vehicle_type IN ('truck','trailer','tipper','tractor','van','car','other')),
  default_party_id uuid REFERENCES parties(id),
  notes text,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS vehicles_updated ON vehicles;
CREATE TRIGGER vehicles_updated BEFORE UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS drivers (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  phone text,
  id_note text,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS drivers_identity ON drivers (lower(name), COALESCE(phone, ''));

CREATE TABLE IF NOT EXISTS weighbridge_transactions (
  id uuid PRIMARY KEY,
  report_no text NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('buy','sell')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','arrival_done','departure_done','closed','cancelled')),
  party_id uuid NOT NULL REFERENCES parties(id),
  item_id uuid NOT NULL REFERENCES items(id),
  vehicle_id uuid REFERENCES vehicles(id),
  plate_front_confirmed text,
  plate_rear_confirmed text,
  driver_name text,
  driver_phone text,
  reference_no text,
  notes text,
  gross_kg numeric(18,3),
  tare_kg numeric(18,3),
  net_kg numeric(18,3),
  opened_by uuid REFERENCES users(id),
  closed_by uuid REFERENCES users(id),
  opened_at timestamptz NOT NULL,
  closed_at timestamptz,
  station_id uuid REFERENCES stations(id),
  cancel_reason text,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'closed' OR (gross_kg IS NOT NULL AND tare_kg IS NOT NULL AND net_kg IS NOT NULL AND closed_at IS NOT NULL)),
  CHECK (status <> 'cancelled' OR (cancel_reason IS NOT NULL AND cancelled_at IS NOT NULL))
);
DROP TRIGGER IF EXISTS weighbridge_transactions_updated ON weighbridge_transactions;
CREATE TRIGGER weighbridge_transactions_updated BEFORE UPDATE ON weighbridge_transactions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS wbt_opened ON weighbridge_transactions (opened_at DESC);
CREATE INDEX IF NOT EXISTS wbt_on_site ON weighbridge_transactions (opened_at) WHERE status IN ('open','arrival_done');
CREATE INDEX IF NOT EXISTS wbt_party ON weighbridge_transactions (party_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS wbt_vehicle ON weighbridge_transactions (vehicle_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS wbt_closed ON weighbridge_transactions (closed_at DESC) WHERE status = 'closed';
CREATE UNIQUE INDEX IF NOT EXISTS wbt_one_visit_per_vehicle ON weighbridge_transactions (vehicle_id) WHERE status = 'arrival_done';

CREATE TABLE IF NOT EXISTS weighbridge_passes (
  id uuid PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES weighbridge_transactions(id),
  pass_no smallint NOT NULL CHECK (pass_no IN (1, 2)),
  kind text NOT NULL CHECK (kind IN ('arrival','departure')),
  weight_kg numeric(18,3) NOT NULL CHECK (weight_kg > 0),
  weight_source text NOT NULL CHECK (weight_source IN ('ocr','ocr_corrected','manual')),
  manual_reason text,
  scale_reading_id uuid REFERENCES ocr_readings(id),
  captured_at timestamptz NOT NULL,
  operator_id uuid REFERENCES users(id),
  plate_front text,
  plate_rear text,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','overridden')),
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz,
  flags jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, pass_no),
  CHECK ((pass_no = 1) = (kind = 'arrival')),
  CHECK (weight_source <> 'manual' OR (manual_reason IS NOT NULL AND btrim(manual_reason) <> '')),
  CHECK (weight_source = 'manual' OR scale_reading_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS weighbridge_pass_images (
  pass_id uuid NOT NULL REFERENCES weighbridge_passes(id),
  slot text NOT NULL CHECK (slot IN ('front','rear','middle','fourth')),
  evidence_id uuid REFERENCES evidence_images(id),
  plate_reading_id uuid REFERENCES ocr_readings(id),
  weight_reading_id uuid REFERENCES ocr_readings(id),
  text_reading_id uuid REFERENCES ocr_readings(id),
  missing_reason text,
  PRIMARY KEY (pass_id, slot),
  CHECK (evidence_id IS NOT NULL OR (missing_reason IS NOT NULL AND btrim(missing_reason) <> ''))
);

CREATE TABLE IF NOT EXISTS weighbridge_allocations (
  id uuid PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES weighbridge_transactions(id),
  batch_id uuid REFERENCES production_batches(id),
  item_id uuid NOT NULL REFERENCES items(id),
  weight_kg numeric(18,3) NOT NULL CHECK (weight_kg > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wba_unique_line ON weighbridge_allocations (transaction_id, item_id, COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE IF NOT EXISTS weighbridge_events (
  id uuid PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES weighbridge_transactions(id),
  at timestamptz NOT NULL,
  kind text NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  actor_label text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS wbe_transaction ON weighbridge_events (transaction_id, at, id);

CREATE TABLE IF NOT EXISTS weighbridge_stock_links (
  transaction_id uuid NOT NULL REFERENCES weighbridge_transactions(id),
  movement_id uuid NOT NULL REFERENCES stock_movements(id),
  kind text NOT NULL,
  item_id uuid NOT NULL REFERENCES items(id),
  batch_id uuid REFERENCES production_batches(id),
  lot_id uuid REFERENCES stock_lots(id),
  qty_base numeric(18,3) NOT NULL,
  PRIMARY KEY (transaction_id, movement_id)
);

-- Nothing here is ever deleted; events are append-only; a closed or cancelled transaction and its children are frozen.
CREATE OR REPLACE FUNCTION wb_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'weighbridge_no_delete: %', TG_TABLE_NAME; END $$;
CREATE OR REPLACE FUNCTION wb_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append_only: %', TG_TABLE_NAME; END $$;
CREATE OR REPLACE FUNCTION wb_freeze_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('closed','cancelled') THEN RAISE EXCEPTION 'weighbridge_frozen: %', OLD.report_no; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION wb_freeze_children() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent uuid; st text;
BEGIN
  IF TG_TABLE_NAME = 'weighbridge_pass_images' THEN
    SELECT transaction_id INTO parent FROM weighbridge_passes WHERE id = COALESCE(NEW.pass_id, OLD.pass_id);
  ELSE
    parent := COALESCE(NEW.transaction_id, OLD.transaction_id);
  END IF;
  SELECT status INTO st FROM weighbridge_transactions WHERE id = parent;
  IF st IN ('closed','cancelled') THEN RAISE EXCEPTION 'weighbridge_frozen: %', TG_TABLE_NAME; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['weighbridge_transactions','weighbridge_passes','weighbridge_pass_images','weighbridge_allocations','weighbridge_stock_links','vehicles','drivers'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_nodelete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION wb_forbid_delete()', t || '_nodelete', t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS weighbridge_events_immutable ON weighbridge_events;
CREATE TRIGGER weighbridge_events_immutable BEFORE UPDATE OR DELETE ON weighbridge_events FOR EACH ROW EXECUTE FUNCTION wb_events_append_only();
DROP TRIGGER IF EXISTS weighbridge_transactions_freeze ON weighbridge_transactions;
CREATE TRIGGER weighbridge_transactions_freeze BEFORE UPDATE ON weighbridge_transactions FOR EACH ROW EXECUTE FUNCTION wb_freeze_transaction();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['weighbridge_passes','weighbridge_pass_images','weighbridge_allocations'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_freeze', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION wb_freeze_children()', t || '_freeze', t);
  END LOOP;
END $$;

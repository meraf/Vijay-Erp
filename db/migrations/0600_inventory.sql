-- Chapter 6: inventory ledger, lots, balances, reasons, counts, alert rules.
-- stock_movements is an immutable ledger. stock_lots and stock_balances are
-- maintained by the service in the same transaction as the movement.
INSERT INTO number_formats (key, prefix, template) VALUES ('stock_lot', 'LOT', '{PREFIX}-{YYYY}-{SEQ:6}')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS stock_reason_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  names jsonb NOT NULL CHECK (names ? 'en'),
  applies_to text[] NOT NULL,
  sort int NOT NULL DEFAULT 100,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  CHECK (applies_to <@ ARRAY['receipt','adjustment_in','adjustment_out','count_adjustment','reversal']::text[]));

CREATE TABLE IF NOT EXISTS stock_lots (
  id uuid PRIMARY KEY,
  item_id uuid NOT NULL REFERENCES items(id),
  lot_no text NOT NULL,
  batch_id uuid,
  receipt_movement_id uuid NOT NULL,
  source_type text,
  source_id text,
  supplier_id uuid REFERENCES parties(id),
  supplier_lot_no text,
  received_at timestamptz NOT NULL,
  qty_received numeric(18,3) NOT NULL CHECK (qty_received > 0),
  qty_remaining numeric(18,3) NOT NULL CHECK (qty_remaining >= 0),
  closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, lot_no),
  CHECK (qty_remaining <= qty_received),
  CHECK (closed = (qty_remaining = 0)));
CREATE INDEX IF NOT EXISTS stock_lots_open ON stock_lots (item_id, received_at, lot_no) WHERE NOT closed;
CREATE INDEX IF NOT EXISTS stock_lots_supplier ON stock_lots (supplier_id) WHERE supplier_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS stock_movements (
  id uuid PRIMARY KEY,
  number text NOT NULL UNIQUE,
  group_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  item_id uuid NOT NULL REFERENCES items(id),
  kind text NOT NULL CHECK (kind IN ('receipt','issue_production','production_output','dispatch','adjustment_in','adjustment_out','count_adjustment','reversal')),
  direction smallint NOT NULL CHECK (direction IN (1, -1)),
  qty_base numeric(18,3) NOT NULL CHECK (qty_base > 0),
  entered_qty numeric(18,3) NOT NULL CHECK (entered_qty > 0),
  entered_unit text NOT NULL REFERENCES units(code),
  party_id uuid REFERENCES parties(id),
  supplier_lot_no text,
  lot_id uuid REFERENCES stock_lots(id) DEFERRABLE INITIALLY DEFERRED,
  batch_id uuid,
  source_type text,
  source_id text,
  reason_code_id uuid REFERENCES stock_reason_codes(id),
  notes text,
  attachments jsonb NOT NULL DEFAULT '[]',
  reversal_of uuid UNIQUE REFERENCES stock_movements(id),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  client_mutation_id uuid UNIQUE,
  CHECK ((kind IN ('receipt','production_output','adjustment_in') AND direction = 1)
      OR (kind IN ('issue_production','dispatch','adjustment_out') AND direction = -1)
      OR kind IN ('count_adjustment','reversal')),
  CHECK ((kind = 'reversal') = (reversal_of IS NOT NULL)));
CREATE INDEX IF NOT EXISTS stock_movements_item ON stock_movements (item_id, occurred_at DESC, id);
CREATE INDEX IF NOT EXISTS stock_movements_when ON stock_movements (occurred_at DESC, id);
CREATE INDEX IF NOT EXISTS stock_movements_kind ON stock_movements (kind, occurred_at DESC);
CREATE INDEX IF NOT EXISTS stock_movements_lot ON stock_movements (lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_movements_batch ON stock_movements (batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_movements_source ON stock_movements (source_type, source_id);
CREATE INDEX IF NOT EXISTS stock_movements_group ON stock_movements (group_id);
CREATE INDEX IF NOT EXISTS stock_movements_party ON stock_movements (party_id) WHERE party_id IS NOT NULL;
DROP TRIGGER IF EXISTS stock_movements_immutable ON stock_movements;
CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON stock_movements
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_lots_receipt_movement_fk') THEN
    ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_receipt_movement_fk
      FOREIGN KEY (receipt_movement_id) REFERENCES stock_movements(id) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS stock_balances (
  item_id uuid NOT NULL REFERENCES items(id),
  batch_id uuid,
  batch_key uuid GENERATED ALWAYS AS (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  qty_base numeric(18,3) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, batch_key));

CREATE TABLE IF NOT EXISTS stock_count_sessions (
  id uuid PRIMARY KEY,
  number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','counting','review','approved','cancelled')),
  blind boolean NOT NULL DEFAULT false,
  scope text NOT NULL CHECK (scope IN ('all','items')),
  note text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  submitted_at timestamptz,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  client_mutation_id uuid UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now());
DROP TRIGGER IF EXISTS stock_count_sessions_updated ON stock_count_sessions;
CREATE TRIGGER stock_count_sessions_updated BEFORE UPDATE ON stock_count_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS stock_count_lines (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES items(id),
  batch_id uuid,
  batch_key uuid GENERATED ALWAYS AS (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  snapshot_qty numeric(18,3),
  counted_qty numeric(18,3) CHECK (counted_qty >= 0),
  variance numeric(18,3),
  note text,
  counted_by uuid REFERENCES users(id),
  counted_at timestamptz,
  movement_id uuid REFERENCES stock_movements(id),
  UNIQUE (session_id, item_id, batch_key));
CREATE INDEX IF NOT EXISTS stock_count_lines_item ON stock_count_lines (item_id);

-- item_id NULL is the default rule: its min_level applies to items without their own minimum.
CREATE TABLE IF NOT EXISTS stock_alert_rules (
  id uuid PRIMARY KEY,
  item_id uuid REFERENCES items(id),
  min_level numeric(18,3) CHECK (min_level >= 0),
  notify_roles text[] NOT NULL DEFAULT ARRAY['store_keeper','supervisor','manager']::text[],
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS stock_alert_rules_item ON stock_alert_rules ((COALESCE(item_id, '00000000-0000-0000-0000-000000000000'::uuid)));

CREATE TABLE IF NOT EXISTS stock_alert_state (
  item_id uuid PRIMARY KEY REFERENCES items(id),
  breached boolean NOT NULL DEFAULT false,
  episodes int NOT NULL DEFAULT 0,
  since timestamptz);

INSERT INTO stock_reason_codes (code, applies_to, sort, names, is_system) SELECT code, applies_to, sort, names, true FROM (VALUES
  ('opening_balance', ARRAY['adjustment_in']::text[], 10, jsonb_build_object('en','Opening balance','hi','प्रारंभिक शेष','am','የመነሻ ቀሪ ሂሳብ','om','Hambaa jalqabaa')),
  ('found_stock', ARRAY['adjustment_in']::text[], 20, jsonb_build_object('en','Stock found','hi','मिला हुआ स्टॉक','am','የተገኘ ክምችት','om','Kuusaan argame')),
  ('customer_return', ARRAY['adjustment_in']::text[], 30, jsonb_build_object('en','Returned by customer','hi','ग्राहक द्वारा वापसी','am','ከደንበኛ የተመለሰ','om','Maamilaan deebifame')),
  ('damage', ARRAY['adjustment_out']::text[], 40, jsonb_build_object('en','Damaged material','hi','क्षतिग्रस्त माल','am','የተበላሸ ዕቃ','om','Meeshaa miidhame')),
  ('loss_theft', ARRAY['adjustment_out']::text[], 50, jsonb_build_object('en','Loss or theft','hi','हानि या चोरी','am','ኪሳራ ወይም ስርቆት','om','Dhabamuu ykn hannaa')),
  ('process_loss', ARRAY['adjustment_out']::text[], 60, jsonb_build_object('en','Process loss','hi','प्रक्रिया में क्षय','am','የሂደት ብክነት','om','Balleessaa adeemsaa')),
  ('supplier_return', ARRAY['adjustment_out']::text[], 70, jsonb_build_object('en','Returned to supplier','hi','आपूर्तिकर्ता को वापसी','am','ለአቅራቢ የተመለሰ','om','Dhiyeessaaf deebifame')),
  ('measurement_correction', ARRAY['adjustment_in','adjustment_out']::text[], 80, jsonb_build_object('en','Measurement correction','hi','माप सुधार','am','የልኬት ማስተካከያ','om','Sirreeffama safaraa')),
  ('count_correction', ARRAY['count_adjustment']::text[], 90, jsonb_build_object('en','Stock count correction','hi','स्टॉक गणना सुधार','am','የክምችት ቆጠራ ማስተካከያ','om','Sirreeffama lakkaa''insa kuusaa')),
  ('entry_error', ARRAY['reversal']::text[], 100, jsonb_build_object('en','Entry error','hi','प्रविष्टि में त्रुटि','am','የመግቢያ ስህተት','om','Dogoggora galmee')),
  ('duplicate_entry', ARRAY['reversal']::text[], 110, jsonb_build_object('en','Duplicate entry','hi','दोहरी प्रविष्टि','am','ተደራራቢ መግቢያ','om','Galmee lamaffaa')),
  ('wrong_item', ARRAY['reversal']::text[], 120, jsonb_build_object('en','Wrong item or quantity','hi','गलत सामग्री या मात्रा','am','የተሳሳተ ዕቃ ወይም መጠን','om','Meeshaa ykn hanga dogoggoraa'))) AS v(code, applies_to, sort, names)
ON CONFLICT (code) DO NOTHING;

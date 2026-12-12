CREATE TABLE IF NOT EXISTS audit_log (
  seq bigserial PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  at timestamptz NOT NULL,
  actor_user_id uuid,
  actor_label text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  summary jsonb, before jsonb, after jsonb,
  reason text,
  ip text,
  client_mutation_id uuid,
  prev_hash text NOT NULL UNIQUE,
  row_hash text NOT NULL UNIQUE);
CREATE INDEX IF NOT EXISTS audit_at ON audit_log (at);
CREATE INDEX IF NOT EXISTS audit_actor ON audit_log (actor_user_id, at);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log (entity_type, entity_id);
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
DROP TRIGGER IF EXISTS audit_immutable ON audit_log;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

CREATE TABLE IF NOT EXISTS number_formats (
  key text PRIMARY KEY,
  prefix text NOT NULL DEFAULT '',
  template text NOT NULL,
  reset_policy text NOT NULL DEFAULT 'yearly' CHECK (reset_policy IN ('never','yearly','monthly','daily')));
CREATE TABLE IF NOT EXISTS number_sequences (
  key text NOT NULL REFERENCES number_formats(key),
  scope_key text NOT NULL,
  next_value bigint NOT NULL DEFAULT 1 CHECK (next_value > 0),
  PRIMARY KEY (key, scope_key));
INSERT INTO number_formats (key, prefix, template)
SELECT k, p, '{PREFIX}-{YYYY}-{SEQ:6}' FROM (VALUES ('stock_movement','SM'),('weighbridge_report','WB'),('batch','B'),('bundle','BD'),('qc_inspection','QC'),('certificate','CRT'),('payroll_run','PR'),('stock_count','SC')) v(k,p)
ON CONFLICT (key) DO NOTHING;
INSERT INTO number_formats VALUES ('employee','EMP','{PREFIX}-{SEQ:5}','never') ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS client_mutations (
  id uuid PRIMARY KEY,
  user_id uuid,
  route text NOT NULL,
  request_hash text NOT NULL,
  status int,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  role_key text REFERENCES roles(key) ON DELETE CASCADE,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','success','warning','critical')),
  title_key text NOT NULL,
  body_key text NOT NULL,
  params jsonb NOT NULL DEFAULT '{}',
  link text,
  dedupe_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (num_nonnulls(user_id, role_key) = 1));
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_role ON notifications (role_key, created_at DESC);
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id uuid REFERENCES notifications(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id));

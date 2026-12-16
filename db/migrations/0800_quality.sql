-- Chapter 8: quality parameters, versioned templates, inspections, decisions, signed certificates.
CREATE TABLE IF NOT EXISTS qc_parameters (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  names jsonb NOT NULL CHECK (coalesce(names->>'en','') <> ''),
  param_group text NOT NULL CHECK (param_group IN ('chemical','mechanical','physical','other')),
  value_type text NOT NULL CHECK (value_type IN ('numeric','text','pass_fail','computed')),
  unit text,
  decimals smallint NOT NULL DEFAULT 2 CHECK (decimals BETWEEN 0 AND 6),
  formula text CHECK ((value_type = 'computed') = (formula IS NOT NULL)),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qc_templates (
  id uuid PRIMARY KEY,
  names jsonb NOT NULL,
  item_id uuid REFERENCES items(id),
  category_id uuid REFERENCES item_categories(id),
  active boolean NOT NULL DEFAULT true,
  CHECK (num_nonnulls(item_id, category_id) = 1)
);
CREATE INDEX IF NOT EXISTS qc_templates_item ON qc_templates (item_id);
CREATE INDEX IF NOT EXISTS qc_templates_category ON qc_templates (category_id);
CREATE TABLE IF NOT EXISTS qc_template_versions (
  id uuid PRIMARY KEY,
  template_id uuid NOT NULL REFERENCES qc_templates(id),
  version integer NOT NULL CHECK (version > 0),
  standard_text text NOT NULL,
  -- frozen list: {parameterId,key,limitMin,limitMax,expectedText,comparison,sort}
  parameters jsonb NOT NULL CHECK (jsonb_typeof(parameters) = 'array'),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (template_id, version)
);
CREATE TABLE IF NOT EXISTS qc_inspections (
  id uuid PRIMARY KEY,
  number text NOT NULL UNIQUE,
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  template_version_id uuid NOT NULL REFERENCES qc_template_versions(id),
  sample_refs text,
  status text NOT NULL DEFAULT 'entered' CHECK (status IN ('entered','submitted','approved','rejected')),
  overall text NOT NULL DEFAULT 'pending' CHECK (overall IN ('pass','fail','pending')),
  entered_by uuid NOT NULL REFERENCES users(id),
  submitted_at timestamptz,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qc_inspections_batch ON qc_inspections (batch_id, created_at DESC);
CREATE TABLE IF NOT EXISTS qc_inspection_values (
  id uuid PRIMARY KEY,
  inspection_id uuid NOT NULL REFERENCES qc_inspections(id) ON DELETE CASCADE,
  parameter_id uuid NOT NULL REFERENCES qc_parameters(id),
  raw_value text NOT NULL,
  numeric_value numeric(18,6),
  result text NOT NULL CHECK (result IN ('pass','fail','reported')),
  sample_no integer NOT NULL CHECK (sample_no > 0),
  UNIQUE (inspection_id, parameter_id, sample_no)
);
CREATE TABLE IF NOT EXISTS qc_decisions (
  id uuid PRIMARY KEY,
  inspection_id uuid NOT NULL REFERENCES qc_inspections(id),
  decision text NOT NULL CHECK (decision IN ('release','reject','rework')),
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  decided_by uuid NOT NULL REFERENCES users(id),
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qc_decisions_inspection ON qc_decisions (inspection_id);
CREATE TABLE IF NOT EXISTS signing_keys (
  id uuid PRIMARY KEY,
  public_key text NOT NULL,
  encrypted_private_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS signing_keys_one_active ON signing_keys (active) WHERE active;
CREATE TABLE IF NOT EXISTS certificates (
  id uuid PRIMARY KEY,
  number text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','superseded','revoked')),
  inspection_id uuid NOT NULL REFERENCES qc_inspections(id),
  batch_id uuid NOT NULL REFERENCES production_batches(id),
  customer_party_id uuid NOT NULL REFERENCES parties(id),
  order_ref text,
  bundles_covered text NOT NULL,
  issued_at timestamptz NOT NULL,
  content jsonb NOT NULL,
  content_hash text NOT NULL,
  signature text NOT NULL,
  signing_key_id uuid NOT NULL REFERENCES signing_keys(id),
  prev_certificate_hash text NOT NULL UNIQUE, -- unique: the chain cannot fork
  verify_token text NOT NULL UNIQUE,
  supersedes_id uuid UNIQUE REFERENCES certificates(id),
  revoked_reason text CHECK (status <> 'revoked' OR revoked_reason IS NOT NULL),
  UNIQUE (number, version)
);
CREATE INDEX IF NOT EXISTS certificates_batch ON certificates (batch_id, issued_at DESC);

CREATE OR REPLACE FUNCTION quality_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'quality record is immutable' USING ERRCODE = 'check_violation'; END $$;
CREATE OR REPLACE FUNCTION quality_guard_certificate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'revoked_reason') <> (to_jsonb(OLD) - 'status' - 'revoked_reason')
     OR OLD.status = 'revoked' OR (OLD.status = 'superseded' AND NEW.status <> 'revoked') THEN
    RAISE EXCEPTION 'certificate is frozen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS qc_template_versions_immutable ON qc_template_versions;
CREATE TRIGGER qc_template_versions_immutable BEFORE UPDATE OR DELETE ON qc_template_versions FOR EACH ROW EXECUTE FUNCTION quality_forbid_change();
DROP TRIGGER IF EXISTS certificates_guard ON certificates;
CREATE TRIGGER certificates_guard BEFORE UPDATE ON certificates FOR EACH ROW EXECUTE FUNCTION quality_guard_certificate();
DROP TRIGGER IF EXISTS certificates_no_delete ON certificates;
CREATE TRIGGER certificates_no_delete BEFORE DELETE ON certificates FOR EACH ROW EXECUTE FUNCTION quality_forbid_change();

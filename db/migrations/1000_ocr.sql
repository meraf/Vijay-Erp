CREATE TABLE IF NOT EXISTS evidence_images (
  id uuid PRIMARY KEY,
  storage_key text NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size integer NOT NULL CHECK (size > 0 AND size <= 4194304),
  mime text NOT NULL CHECK (mime = 'image/jpeg'),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  captured_at timestamptz NOT NULL,
  station_id uuid REFERENCES stations(id),
  slot text CHECK (slot IN ('front','rear','middle','fourth')),
  device_fingerprint text,
  capture_meta jsonb NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ocr_readings (
  id uuid PRIMARY KEY,
  evidence_id uuid NOT NULL REFERENCES evidence_images(id),
  kind text NOT NULL CHECK (kind IN ('plate','weight','text')),
  raw_text text NOT NULL,
  normalized_value text,
  confidence numeric(5,4) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  engine text NOT NULL,
  engine_version text NOT NULL,
  bbox jsonb,
  candidates jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ocr_confirmations (
  id uuid PRIMARY KEY,
  reading_id uuid NOT NULL REFERENCES ocr_readings(id),
  confirmed_value text,
  status text NOT NULL CHECK (status IN ('confirmed_as_read','overridden','rejected')),
  original_value text,
  reason text,
  user_id uuid NOT NULL REFERENCES users(id),
  at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'rejected') = (confirmed_value IS NULL))
);
CREATE INDEX IF NOT EXISTS evidence_images_station ON evidence_images (station_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS ocr_readings_evidence ON ocr_readings (evidence_id);
CREATE INDEX IF NOT EXISTS ocr_confirmations_reading ON ocr_confirmations (reading_id, at DESC);
CREATE OR REPLACE FUNCTION ocr_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append_only: %', TG_TABLE_NAME; END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['evidence_images','ocr_readings','ocr_confirmations'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_immutable', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ocr_append_only()', t || '_immutable', t);
  END LOOP;
END $$;

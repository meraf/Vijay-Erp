CREATE TABLE IF NOT EXISTS stations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  kind text NOT NULL DEFAULT 'weighbridge' CHECK (kind IN ('weighbridge','gate','other')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS camera_assignments (
  id uuid PRIMARY KEY,
  station_id uuid NOT NULL REFERENCES stations(id),
  slot text NOT NULL CHECK (slot IN ('front','rear','middle','fourth')),
  source_type text NOT NULL CHECK (source_type IN ('usb','gateway','url')),
  device_fingerprint text NOT NULL,
  display_name text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}',
  purpose text NOT NULL CHECK (purpose IN ('plate','scale_display','overall','none')),
  roi jsonb,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','connecting','reconnecting','lost')),
  last_seen_at timestamptz,
  UNIQUE (station_id, slot),
  UNIQUE (station_id, device_fingerprint)
);
CREATE TABLE IF NOT EXISTS camera_events (
  id uuid PRIMARY KEY,
  station_id uuid NOT NULL REFERENCES stations(id),
  slot text CHECK (slot IN ('front','rear','middle','fourth')),
  event text NOT NULL CHECK (event IN ('detected','assigned','lost','restored')),
  device_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS camera_events_station ON camera_events (station_id, created_at DESC);

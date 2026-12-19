-- Saved filter presets of the report viewer. One row per user, report and name; private to that user.
CREATE TABLE IF NOT EXISTS report_presets (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id text NOT NULL CHECK (length(report_id) BETWEEN 1 AND 100),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(filters) = 'object'),
  created_at timestamptz NOT NULL,
  UNIQUE (user_id, report_id, name)
);
CREATE INDEX IF NOT EXISTS report_presets_user_report_idx ON report_presets (user_id, report_id);

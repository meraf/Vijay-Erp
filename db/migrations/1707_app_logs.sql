CREATE TABLE IF NOT EXISTS app_logs (
  id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL, message text NOT NULL, request_id text);
CREATE INDEX IF NOT EXISTS app_logs_at ON app_logs (at);

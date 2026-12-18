-- Fixed-window request counters used by apiRoute's rate-limit helper (login attempts, expensive endpoints).
CREATE TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count int NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (key, window_start));
CREATE INDEX IF NOT EXISTS rate_limits_window ON rate_limits (window_start);
-- Lets stale in-progress idempotency claims be found cheaply.
CREATE INDEX IF NOT EXISTS client_mutations_created ON client_mutations (created_at);

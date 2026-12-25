CREATE TABLE IF NOT EXISTS report_favourites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, report_id)
);

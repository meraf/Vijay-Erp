CREATE TABLE IF NOT EXISTS dashboard_layouts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  widget_order jsonb NOT NULL DEFAULT '[]',
  hidden jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now()
);

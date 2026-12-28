-- Step B14: a person's own notification choices, and who has already been offered the first-login tour.
-- Both are personal screen settings, so they are never synced to head office (see sync/config.ts).
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  muted_types jsonb NOT NULL DEFAULT '[]',
  desktop boolean NOT NULL DEFAULT false,
  quiet_from text CHECK (quiet_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_to text CHECK (quiet_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((quiet_from IS NULL) = (quiet_to IS NULL))
);
CREATE TABLE IF NOT EXISTS user_tours (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL
);

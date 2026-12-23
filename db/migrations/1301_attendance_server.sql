-- Chapter 13 part 1: sheet workflow columns, optional per-shift grace, hr.* permission keys renamed to hr.employees.*.
ALTER TABLE shift_sheets ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES users(id);
ALTER TABLE shift_sheets ADD COLUMN IF NOT EXISTS submitted_at timestamptz;
ALTER TABLE shift_sheets ADD COLUMN IF NOT EXISTS decided_by uuid REFERENCES users(id);
ALTER TABLE shift_sheets ADD COLUMN IF NOT EXISTS decided_at timestamptz;
ALTER TABLE shift_sheets ADD COLUMN IF NOT EXISTS decision_note text;
CREATE UNIQUE INDEX IF NOT EXISTS shift_sheets_one_live ON shift_sheets
  (coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid), work_date, shift_id) WHERE status <> 'rejected';
-- NULL = use the plant grace setting.
ALTER TABLE shifts ALTER COLUMN grace_minutes DROP NOT NULL;
ALTER TABLE shifts ALTER COLUMN grace_minutes DROP DEFAULT;
CREATE INDEX IF NOT EXISTS attendance_days_unverified ON attendance_days (work_date) WHERE NOT verified;

-- Existing databases only (a fresh one has no rows yet, and the seed grants the new keys itself).
INSERT INTO permissions (key, "group") SELECT 'hr.employees.view', 'hr' FROM permissions WHERE key = 'hr.view' ON CONFLICT DO NOTHING;
INSERT INTO permissions (key, "group") SELECT 'hr.employees.manage', 'hr' FROM permissions WHERE key = 'hr.manage' ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_key, permission_key)
  SELECT role_key, 'hr.employees.view' FROM role_permissions WHERE permission_key = 'hr.view' ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_key, permission_key)
  SELECT role_key, 'hr.employees.manage' FROM role_permissions WHERE permission_key = 'hr.manage' AND role_key <> 'manager' ON CONFLICT DO NOTHING;
DELETE FROM permissions WHERE key IN ('hr.view', 'hr.manage');
DELETE FROM role_permissions WHERE role_key = 'manager' AND permission_key IN ('attendance.enter', 'attendance.sheets', 'attendance.devices');

-- The system stock reason codes were seeded with random ids, so a plant database and a head-office database that were
-- installed separately held the same codes under different ids and the first sync push failed on the unique code.
-- Give them ids derived from the code (version 8 UUID). Rows already used by a stock movement keep their id, because
-- movements are append-only; such an installation must copy its database to the other side instead.
DO $$
DECLARE r record; stable uuid;
BEGIN
  FOR r IN SELECT c.id, c.code FROM stock_reason_codes c
    WHERE c.is_system AND NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.reason_code_id = c.id)
  LOOP
    stable := overlay(overlay(md5('stock_reason_codes:' || r.code) placing '8' from 13 for 1) placing '8' from 17 for 1)::uuid;
    CONTINUE WHEN stable = r.id;
    UPDATE stock_reason_codes SET id = stable WHERE id = r.id;
    DELETE FROM sync_outbox WHERE acked_at IS NULL AND table_name = 'stock_reason_codes' AND row_id = r.id::text;
  END LOOP;
END $$;

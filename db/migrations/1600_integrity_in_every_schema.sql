-- Two earlier migrations (0600, 0700) guard their foreign keys with a check on the constraint NAME across the whole database.
-- In a database that holds the tables in more than one schema (test runs, a second copy for staging) that check can skip the
-- constraint. This migration (re)adds both, looking only at the table in the current schema. Safe to run twice; a no-op when
-- the constraints exist.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_lots_receipt_movement_fk' AND conrelid = 'stock_lots'::regclass) THEN
    ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_receipt_movement_fk
      FOREIGN KEY (receipt_movement_id) REFERENCES stock_movements(id) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

DO $$
DECLARE orphans bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_batch_fk' AND conrelid = 'stock_movements'::regclass) THEN
    SELECT count(*) INTO orphans FROM stock_movements m
      WHERE m.batch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM production_batches b WHERE b.id = m.batch_id);
    IF orphans > 0 THEN
      RAISE EXCEPTION 'stock_movements has % rows whose batch_id matches no production batch; fix them first', orphans;
    END IF;
    ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_batch_fk FOREIGN KEY (batch_id) REFERENCES production_batches(id);
  END IF;
END $$;

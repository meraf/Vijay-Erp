CREATE OR REPLACE FUNCTION sync_queue_blob() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('sync.applying', true) IS DISTINCT FROM 'on' THEN
    INSERT INTO sync_blob_queue (file_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS zz_sync_blob ON files;
CREATE TRIGGER zz_sync_blob AFTER INSERT ON files FOR EACH ROW EXECUTE FUNCTION sync_queue_blob();
INSERT INTO sync_blob_queue (file_id) SELECT id FROM files ON CONFLICT DO NOTHING;

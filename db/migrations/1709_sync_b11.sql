-- Gate photos and issued PDFs have no `files` row, so 1706 never queued them.
ALTER TABLE sync_blob_queue ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'files';
ALTER TABLE sync_blob_queue DROP CONSTRAINT IF EXISTS sync_blob_queue_pkey;
ALTER TABLE sync_blob_queue ADD PRIMARY KEY (source, file_id);
CREATE OR REPLACE FUNCTION sync_queue_blob() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('sync.applying', true) IS DISTINCT FROM 'on' THEN
    INSERT INTO sync_blob_queue (source, file_id) VALUES (TG_TABLE_NAME, NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS zz_sync_blob ON evidence_images;
CREATE TRIGGER zz_sync_blob AFTER INSERT ON evidence_images FOR EACH ROW EXECUTE FUNCTION sync_queue_blob();
DROP TRIGGER IF EXISTS zz_sync_blob ON generated_documents;
CREATE TRIGGER zz_sync_blob AFTER INSERT ON generated_documents FOR EACH ROW EXECUTE FUNCTION sync_queue_blob();
INSERT INTO sync_blob_queue (source, file_id) SELECT 'evidence_images', id FROM evidence_images ON CONFLICT DO NOTHING;
INSERT INTO sync_blob_queue (source, file_id) SELECT 'generated_documents', id FROM generated_documents ON CONFLICT DO NOTHING;

ALTER TABLE sync_state ADD COLUMN IF NOT EXISTS requested_at timestamptz;
ALTER TABLE sync_conflicts ADD COLUMN IF NOT EXISTS op text NOT NULL DEFAULT 'upsert';
ALTER TABLE sync_conflicts ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
CREATE INDEX IF NOT EXISTS sync_conflicts_open ON sync_conflicts (created_at DESC) WHERE resolved_at IS NULL;

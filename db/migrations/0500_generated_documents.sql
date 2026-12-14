-- Issued PDFs. Rows are evidence: they are added, never changed or removed.
CREATE TABLE IF NOT EXISTS generated_documents (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 64),
  entity_type text NOT NULL CHECK (length(entity_type) BETWEEN 1 AND 64),
  entity_id text NOT NULL CHECK (length(entity_id) BETWEEN 1 AND 128),
  locale text NOT NULL CHECK (locale IN ('en','hi','am','om')),
  version int NOT NULL CHECK (version > 0),
  storage_key text NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint NOT NULL CHECK (size > 0),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, entity_type, entity_id, locale, version));
CREATE INDEX IF NOT EXISTS generated_documents_entity ON generated_documents (entity_type, entity_id, created_at DESC);
DROP TRIGGER IF EXISTS generated_documents_immutable ON generated_documents;
CREATE TRIGGER generated_documents_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON generated_documents
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

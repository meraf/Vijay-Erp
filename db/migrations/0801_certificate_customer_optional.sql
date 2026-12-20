-- Chapter 8: a certificate may be issued without a named customer (stock certificate); the frozen content still records who it was for.
ALTER TABLE certificates ALTER COLUMN customer_party_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS certificates_inspection ON certificates (inspection_id, number, version DESC);

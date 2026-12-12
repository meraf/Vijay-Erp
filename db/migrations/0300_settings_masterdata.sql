CREATE TABLE IF NOT EXISTS app_settings (
  key text NOT NULL,
  scope text NOT NULL DEFAULT 'global' CHECK (scope IN ('global','station')),
  scope_id text NOT NULL DEFAULT '',
  value jsonb NOT NULL,
  version int NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, scope, scope_id),
  CHECK ((scope = 'global') = (scope_id = '')));

CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint NOT NULL CHECK (size >= 0),
  mime text NOT NULL,
  purpose text NOT NULL,
  uploaded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS units (
  code text PRIMARY KEY,
  names jsonb NOT NULL CHECK (names ? 'en'),
  dimension text NOT NULL CHECK (dimension IN ('mass','count','length')),
  is_system boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS unit_conversions (
  from_unit text PRIMARY KEY REFERENCES units(code) ON DELETE CASCADE,
  to_unit text NOT NULL REFERENCES units(code),
  factor numeric(24,12) NOT NULL CHECK (factor > 0));

INSERT INTO units (code, dimension, is_system, names)
SELECT c, d, true, jsonb_build_object('en', en, 'hi', hi, 'am', am, 'om', om) FROM (VALUES
 ('kg','mass','Kilogram','किलोग्राम','ኪሎግራም','Kiiloogiraamii'),
 ('t','mass','Tonne','टन','ቶን','Toonii'),
 ('g','mass','Gram','ग्राम','ግራም','Giraamii'),
 ('pcs','count','Piece','नग','ቁራጭ','Cittuu'),
 ('bundle','count','Bundle','बंडल','እስር','Hidhaa'),
 ('m','length','Metre','मीटर','ሜትር','Meetirii'),
 ('mm','length','Millimetre','मिलीमीटर','ሚሊሜትር','Miiliimeetirii')) v(c,d,en,hi,am,om)
ON CONFLICT (code) DO NOTHING;
-- A bundle has no fixed factor: it depends on the item.
INSERT INTO unit_conversions VALUES ('kg','kg',1),('t','kg',1000),('g','kg',0.001),('pcs','pcs',1),('m','m',1),('mm','m',0.001)
ON CONFLICT (from_unit) DO NOTHING;

CREATE TABLE IF NOT EXISTS item_categories (id uuid PRIMARY KEY, names jsonb NOT NULL CHECK (names ? 'en'), is_active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS items (
  id uuid PRIMARY KEY,
  code citext NOT NULL UNIQUE,
  names jsonb NOT NULL CHECK (names ? 'en'),
  type text NOT NULL CHECK (type IN ('raw_material','scrap','finished_product','consumable')),
  category_id uuid REFERENCES item_categories(id),
  base_unit text NOT NULL REFERENCES units(code),
  allowed_units text[] NOT NULL DEFAULT '{}',
  min_stock numeric(18,3) CHECK (min_stock >= 0),
  batch_tracked boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  grade text,
  scrap_grade text,
  diameter_mm numeric(8,3) CHECK (diameter_mm > 0),
  kg_per_metre numeric(12,6) CHECK (kg_per_metre > 0),
  kg_per_piece numeric(12,6) CHECK (kg_per_piece > 0),
  standard_length_m numeric(8,3) CHECK (standard_length_m > 0),
  bundle_pieces int CHECK (bundle_pieces > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS parties (
  id uuid PRIMARY KEY,
  code citext NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('supplier','customer','both')),
  names jsonb NOT NULL CHECK (names ? 'en'),
  contact_person text,
  phones text[] NOT NULL DEFAULT '{}',
  email text,
  address text,
  tax_ids jsonb NOT NULL DEFAULT '[]',
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
DROP TRIGGER IF EXISTS items_updated ON items;
CREATE TRIGGER items_updated BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS parties_updated ON parties;
CREATE TRIGGER parties_updated BEFORE UPDATE ON parties FOR EACH ROW EXECUTE FUNCTION set_updated_at();

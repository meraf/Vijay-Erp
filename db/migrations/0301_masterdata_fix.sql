-- Step 14 (Fix 06 part 1): master data hardening. Safe to run more than once.

-- Lookups used by the list screens and the CSV import.
CREATE INDEX IF NOT EXISTS items_type_idx ON items (type);
CREATE INDEX IF NOT EXISTS items_category_idx ON items (category_id) WHERE category_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS parties_type_idx ON parties (type);
CREATE INDEX IF NOT EXISTS item_categories_name_idx ON item_categories (lower(names->>'en'));

-- The base unit is always one of an item's allowed units.
UPDATE items SET allowed_units = array_append(allowed_units, base_unit) WHERE NOT (base_unit = ANY (allowed_units));

-- Built-in units: make sure every one has a name in all four languages (existing non-blank names are kept).
UPDATE units u SET names = d.names || COALESCE((SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(u.names) e WHERE btrim(e.value #>> '{}') <> ''), '{}'::jsonb)
FROM (SELECT c, jsonb_build_object('en', en, 'hi', hi, 'am', am, 'om', om) AS names FROM (VALUES
 ('kg','Kilogram','किलोग्राम','ኪሎግራም','Kiiloogiraamii'),
 ('t','Tonne','टन','ቶን','Toonii'),
 ('g','Gram','ग्राम','ግራም','Giraamii'),
 ('pcs','Piece','नग','ቁራጭ','Cittuu'),
 ('bundle','Bundle','बंडल','እስር','Hidhaa'),
 ('m','Metre','मीटर','ሜትር','Meetirii'),
 ('mm','Millimetre','मिलीमीटर','ሚሊሜትር','Miiliimeetirii')) v(c, en, hi, am, om)) d
WHERE u.code = d.c AND u.is_system;

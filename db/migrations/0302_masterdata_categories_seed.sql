-- Step 15: example item categories for a rebar plant, names in the four UI languages.
-- Inserted only when no category with the same English name exists, so edited or renamed rows are never touched.
INSERT INTO item_categories (id, names, is_active)
SELECT v.id::uuid, v.names::jsonb, true
FROM (VALUES
  ('0192f000-0000-7000-8000-000000000301', '{"en":"Reinforcing bars (TMT)","hi":"सरिया (TMT)","am":"የግንባታ ብረት (TMT)","om":"Sibiila ijaarsaa (TMT)"}'),
  ('0192f000-0000-7000-8000-000000000302', '{"en":"Billets and ingots","hi":"बिलेट और इंगट","am":"ቢሌትና ኢንጎት","om":"Bilee fi inkootii"}'),
  ('0192f000-0000-7000-8000-000000000303', '{"en":"Ferrous scrap","hi":"लौह स्क्रैप","am":"የብረት ቆሻሻ","om":"Sibiila kudhaamaa"}'),
  ('0192f000-0000-7000-8000-000000000304', '{"en":"Alloys and additives","hi":"मिश्रधातु और योजक","am":"ቅይጦችና ተጨማሪዎች","om":"Makaa sibiilaa fi dabalataalee"}'),
  ('0192f000-0000-7000-8000-000000000305', '{"en":"Rolling mill consumables","hi":"रोलिंग मिल उपभोग्य सामग्री","am":"የሮሊንግ ሚል ፍጆታ ዕቃዎች","om":"Meeshaalee fayyadamaa mil rolinguu"}'),
  ('0192f000-0000-7000-8000-000000000306', '{"en":"Packing and binding","hi":"पैकिंग और बाँधने की सामग्री","am":"ማሸጊያና ማሰሪያ","om":"Maxxansuu fi hidhuu"}'),
  ('0192f000-0000-7000-8000-000000000307', '{"en":"Spare parts and tools","hi":"पुर्ज़े और औज़ार","am":"መለዋወጫና መሣሪያዎች","om":"Kutaalee bakka bu’anii fi meeshaalee"}')
) AS v(id, names)
WHERE NOT EXISTS (SELECT 1 FROM item_categories c WHERE lower(c.names->>'en') = lower(v.names::jsonb->>'en'))
ON CONFLICT (id) DO NOTHING;

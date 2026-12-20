import type { Comparison, Names, ParamGroup, ValueType } from './types';

/**
 * Example template from the proposal's sample certificate (B500B, 16 mm). The limits are the sample's, NOT a statement that any
 * standard is met: the client's QC Manager must confirm them. The label below is part of the template name and standard text.
 */
export const EXAMPLE_NAMES: Names = {
  en: 'B500B 16 mm (Example only - confirm limits with Vijay\'s QC Manager)',
  hi: 'B500B 16 mm (केवल उदाहरण - सीमाएँ विजय के क्यूसी मैनेजर से पुष्ट करें)',
  am: 'B500B 16 ሚሜ (ምሳሌ ብቻ - ገደቦችን ከቪጃይ የጥራት ሥራ አስኪያጅ ጋር ያረጋግጡ)',
  om: 'B500B 16 mm (Fakkeenya qofa - daangaawwan Hogganaa Qulqullina Vijay waliin mirkaneessaa)',
};
export const EXAMPLE_STANDARD_TEXT = "Example only - confirm limits with Vijay's QC Manager. The limits are copied from the proposal's sample certificate (B500B, 16 mm); no compliance with any standard is claimed.";

export interface ExampleParam {
  key: string; names: Names; group: ParamGroup; valueType: ValueType; unit: string | null; decimals: number; formula: string | null;
  comparison: Comparison; limitMin: string | null; limitMax: string | null; expectedText: string | null;
}
const p = (key: string, en: string, hi: string, am: string, om: string, group: ParamGroup, valueType: ValueType, unit: string | null, decimals: number,
  comparison: Comparison, limitMin: string | null, limitMax: string | null, expectedText: string | null = null, formula: string | null = null): ExampleParam =>
  ({ key, names: { en, hi, am, om }, group, valueType, unit, decimals, formula, comparison, limitMin, limitMax, expectedText });

export const EXAMPLE_PARAMS: readonly ExampleParam[] = [
  p('c', 'Carbon (C)', 'कार्बन (C)', 'ካርቦን (C)', 'Kaarboonii (C)', 'chemical', 'numeric', '%', 3, 'max', null, '0.24'),
  p('p', 'Phosphorus (P)', 'फॉस्फोरस (P)', 'ፎስፈረስ (P)', 'Foosforasii (P)', 'chemical', 'numeric', '%', 3, 'max', null, '0.055'),
  p('s', 'Sulphur (S)', 'सल्फर (S)', 'ሰልፈር (S)', 'Salfarii (S)', 'chemical', 'numeric', '%', 3, 'max', null, '0.055'),
  p('ce', 'Carbon equivalent (CE)', 'कार्बन समतुल्य (CE)', 'የካርቦን አቻ (CE)', 'Kaarboonii wal-qixaa (CE)', 'chemical', 'numeric', '%', 3, 'max', null, '0.52'),
  p('reh', 'Yield strength (ReH)', 'यील्ड सामर्थ्य (ReH)', 'የመለጠጥ ጥንካሬ (ReH)', 'Cimina laafuu (ReH)', 'mechanical', 'numeric', 'MPa', 0, 'min', '500', null),
  p('rm', 'Tensile strength (Rm)', 'तन्य सामर्थ्य (Rm)', 'የመሳብ ጥንካሬ (Rm)', 'Cimina harkisuu (Rm)', 'mechanical', 'numeric', 'MPa', 0, 'reported_only', null, null),
  p('rm_reh', 'Rm / ReH ratio', 'Rm / ReH अनुपात', 'የ Rm / ReH ምጣኔ', 'Qabxii Rm / ReH', 'mechanical', 'computed', null, 2, 'min', '1.08', null, null, 'rm / reh'),
  p('agt', 'Total elongation at max force (Agt)', 'अधिकतम बल पर कुल दीर्घीकरण (Agt)', 'በከፍተኛ ኃይል ጠቅላላ ርዝመት መጨመር (Agt)', 'Dheerachuu waliigalaa humna olaanaa irratti (Agt)', 'mechanical', 'numeric', '%', 1, 'min', '5.0', null),
  p('bend', 'Bend / rebend test (no cracks)', 'मोड़ / पुनः मोड़ परीक्षण (दरार नहीं)', 'የማጠፍ / እንደገና የማጠፍ ሙከራ (ስንጥቅ የለም)', 'Qorannoo goleessuu / deebisanii goleessuu (cabiinsi hin jiru)', 'mechanical', 'pass_fail', null, 0, 'equals', null, null, 'pass'),
  p('mass_per_metre', 'Mass per metre (nominal 1.578)', 'द्रव्यमान प्रति मीटर (नाममात्र 1.578)', 'ክብደት በሜትር (ስመ 1.578)', 'Ulfaatina meetira tokkoo (maqaa 1.578)', 'physical', 'numeric', 'kg/m', 3, 'reported_only', null, null, '1.578'),
];

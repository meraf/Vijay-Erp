export interface PlatePattern {
  id: string;
  label: string;
  regex: string;
  /** Examples give the letter/digit shape used to fix confusable characters. */
  examples: string[];
  /** false: never rewrite characters (free-form). */
  positional: boolean;
}

export const PLATE_PRESETS: PlatePattern[] = [
  { id: 'in_state', label: 'India (state)', regex: '^[A-Z]{2}\\d{1,2}[A-Z]{1,3}\\d{4}$', examples: ['MH12AB1234', 'MH12A1234', 'DL1CAB1234'], positional: true },
  { id: 'in_bh', label: 'India (BH)', regex: '^\\d{2}BH\\d{4}[A-Z]{1,2}$', examples: ['22BH1234AA', '22BH1234A'], positional: true },
  { id: 'et_generic', label: 'Ethiopia', regex: '^\\d?[A-Z]{2}\\d{4,6}$', examples: ['3AA12345', '3AA1234', 'AA12345'], positional: true },
  { id: 'free', label: 'Free-form', regex: '^[A-Z0-9]{3,12}$', examples: [], positional: false },
];

const TO_DIGIT: Record<string, string> = { O: '0', I: '1', B: '8', S: '5', Z: '2', G: '6' };
const TO_LETTER: Record<string, string> = Object.fromEntries(Object.entries(TO_DIGIT).map(([l, d]) => [d, l]));

export const cleanPlate = (raw: string) => raw.toUpperCase().replace(/[\s.\-]/g, '');

export interface PlateResult { value: string; patternId: string | null; corrections: number }

function fit(text: string, shape: string): { value: string; corrections: number } {
  let corrections = 0;
  const value = Array.from(text, (c, i) => {
    const map = /\d/.test(shape[i] ?? '') ? TO_DIGIT : TO_LETTER;
    const next = map[c] ?? c;
    if (next !== c) corrections++;
    return next;
  }).join('');
  return { value, corrections };
}

/** Positional patterns win (fewest corrections); free-form is the fallback. */
export function normalizePlate(raw: string, patterns: PlatePattern[] = PLATE_PRESETS): PlateResult {
  const text = cleanPlate(raw);
  let best: PlateResult | null = null;
  for (const p of patterns.filter((x) => x.positional)) {
    const re = new RegExp(p.regex);
    const tries = re.test(text) ? [{ value: text, corrections: 0 }] : p.examples.filter((e) => e.length === text.length).map((e) => fit(text, e));
    for (const t of tries) {
      if (re.test(t.value) && (!best || t.corrections < best.corrections)) best = { ...t, patternId: p.id };
    }
  }
  if (best) return best;
  const free = patterns.find((p) => !p.positional && new RegExp(p.regex).test(text));
  return { value: text, patternId: free?.id ?? null, corrections: 0 };
}

export function rankPlateCandidates(candidates: { text: string; confidence: number }[], patterns: PlatePattern[] = PLATE_PRESETS) {
  return candidates
    .map((c) => {
      const r = normalizePlate(c.text, patterns);
      const positional = patterns.some((p) => p.id === r.patternId && p.positional);
      const weight = positional ? 1 : r.patternId ? 0.8 : 0.5;
      return { ...r, raw: c.text, confidence: c.confidence, score: c.confidence * weight * Math.max(0, 1 - 0.05 * r.corrections) };
    })
    .sort((a, b) => b.score - a.score);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length]!;
}

/** threshold = largest allowed edit distance as a share of the longer plate (0..1). */
export function platesAgree(front: string, rear: string, threshold: number): boolean {
  const a = cleanPlate(front);
  const b = cleanPlate(rear);
  if (!a || !b) return false;
  return distance(a, b) / Math.max(a.length, b.length) <= threshold;
}

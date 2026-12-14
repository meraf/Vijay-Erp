export interface SizedColumn { key: string; header: string; weight?: number }

/** Ethiopic and Devanagari glyphs are wider than Latin ones. */
const visualLength = (text: string) =>
  Array.from(text).reduce((sum, c) => sum + (/[\u0900-\u097f\u1200-\u139f]/.test(c) ? 1.3 : 1), 0);

/** Percentage widths from content length. An explicit `weight` replaces the estimate. */
export function columnWidths(columns: SizedColumn[], rows: Record<string, string>[], sample = 200) {
  const weights = columns.map(({ key, header, weight }) => {
    if (weight !== undefined) return weight;
    // A header may wrap, so its longest word matters more than its full length.
    const longestWord = Math.max(...header.split(/\s+/).map(visualLength), 0);
    const longestCell = rows.slice(0, sample).reduce((max, row) => Math.max(max, visualLength(row[key] ?? '')), 0);
    return Math.min(40, Math.max(5, longestWord, longestCell));
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => `${((w / total) * 100).toFixed(3)}%`);
}

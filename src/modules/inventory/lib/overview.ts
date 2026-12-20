/** Pure helpers for the dashboard stock-by-type card. No React, no database. */
export interface TypeCount { type: string; items: number; low: number; out: number }
export interface TypeSummaryRow extends TypeCount { attention: number; okItems: number; okShare: number }

const TYPE_ORDER = ['raw_material', 'scrap', 'finished_product'];

/** One row per item type in a fixed order (unknown types last, by name). `okShare` is the whole-number percent of items above their minimum. */
export function typeSummary(byType: readonly TypeCount[]): TypeSummaryRow[] {
  const rank = (t: string) => { const i = TYPE_ORDER.indexOf(t); return i === -1 ? TYPE_ORDER.length : i; };
  return [...byType]
    .sort((a, b) => rank(a.type) - rank(b.type) || a.type.localeCompare(b.type))
    .map((r) => {
      const attention = r.low + r.out;
      const okItems = Math.max(0, r.items - attention);
      return { ...r, attention, okItems, okShare: r.items > 0 ? Math.round((okItems / r.items) * 100) : 100 };
    });
}

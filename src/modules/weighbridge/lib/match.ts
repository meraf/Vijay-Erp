import { cleanPlate } from '@/modules/ocr/lib/plate';

export interface OnSiteEntry {
  id: string;
  reportNo: string;
  plateFront: string | null;
  plateRear: string | null;
  openedAt: Date | string;
}
export type MatchKind = 'exact' | 'close' | 'ambiguous' | 'none';
export interface MatchResult {
  kind: MatchKind;
  /** Set for `exact` and `close`. */
  match: OnSiteEntry | null;
  /** Entries within the threshold, best first (for `ambiguous`, the operator chooses among them). */
  candidates: OnSiteEntry[];
  /** Every vehicle on site, oldest first. The fallback when nothing matches. */
  picklist: OnSiteEntry[];
}

/** Plate as a comparison key: upper case, letters and digits only. */
export const plateKey = (raw: string | null | undefined) => cleanPlate(raw ?? '').replace(/[^A-Z0-9]/g, '');

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}
/** Share of the longer plate that differs (0 = identical). */
export const plateDifference = (a: string, b: string) => {
  const x = plateKey(a);
  const y = plateKey(b);
  return !x || !y ? 1 : distance(x, y) / Math.max(x.length, y.length);
};

const time = (d: Date | string) => new Date(d).getTime();

/**
 * Pairs the plate shown at departure with a vehicle that is on site. Both plates of each vehicle are tried.
 * `threshold` is the same plate-agreement threshold used for front/rear checks (largest share of differing characters).
 * One clear winner (exact, or the only close one) is returned as the match; several equally good ones are `ambiguous`;
 * anything else falls back to the pick-list of everything on site.
 */
export function matchOpenTransaction(plate: string | null | undefined, onSite: OnSiteEntry[], threshold: number): MatchResult {
  const picklist = [...onSite].sort((a, b) => time(a.openedAt) - time(b.openedAt) || a.reportNo.localeCompare(b.reportNo));
  const key = plateKey(plate);
  if (!key) return { kind: 'none', match: null, candidates: [], picklist };
  const scored = picklist
    .map((entry) => ({ entry, score: Math.min(plateDifference(key, entry.plateFront ?? ''), plateDifference(key, entry.plateRear ?? '')) }))
    .filter((s) => s.score <= threshold)
    .sort((a, b) => a.score - b.score);
  if (scored.length === 0) return { kind: 'none', match: null, candidates: [], picklist };
  const candidates = scored.map((s) => s.entry);
  const best = scored[0]!;
  const tied = scored.filter((s) => s.score === best.score).length > 1;
  if (tied) return { kind: 'ambiguous', match: null, candidates, picklist };
  return { kind: best.score === 0 ? 'exact' : 'close', match: best.entry, candidates, picklist };
}

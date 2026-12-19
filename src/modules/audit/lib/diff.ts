/** Readable before/after comparison of two JSON values for the audit sheet. Pure; no formatting of labels or dates. */
export type DiffKind = 'added' | 'removed' | 'changed';
export interface DiffEntry { path: string; kind: DiffKind; before?: unknown; after?: unknown }

const MAX_DEPTH = 6;
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

const isPrimitiveList = (v: unknown) => Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object');

function walk(before: unknown, after: unknown, path: string, depth: number, out: DiffEntry[]): void {
  if (stableStringify(before) === stableStringify(after)) return;
  const bothObjects = isObject(before) && isObject(after);
  const bothLists = Array.isArray(before) && Array.isArray(after) && !isPrimitiveList(before) && !isPrimitiveList(after);
  if (depth < MAX_DEPTH && (bothObjects || bothLists)) {
    const a = before as Record<string, unknown>;
    const b = after as Record<string, unknown>;
    const keys = bothLists ? Array.from({ length: Math.max((before as unknown[]).length, (after as unknown[]).length) }, (_, i) => String(i)) : [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      const child = path ? (bothLists ? `${path}[${key}]` : `${path}.${key}`) : key;
      const inA = key in a && a[key] !== undefined;
      const inB = key in b && b[key] !== undefined;
      if (inA && inB) walk(a[key], b[key], child, depth + 1, out);
      else if (inB) { if (b[key] !== null) out.push({ path: child, kind: 'added', after: b[key] }); }
      else if (inA && a[key] !== null) out.push({ path: child, kind: 'removed', before: a[key] });
    }
    return;
  }
  const missingBefore = before === null || before === undefined;
  const missingAfter = after === null || after === undefined;
  if (missingBefore && !missingAfter) out.push({ path, kind: 'added', after });
  else if (!missingBefore && missingAfter) out.push({ path, kind: 'removed', before });
  else out.push({ path, kind: 'changed', before, after });
}

/** Differences between two snapshots, one entry per changed leaf. A row with only one side shows every leaf as added or removed. */
export function diffJson(before: unknown, after: unknown): DiffEntry[] {
  const out: DiffEntry[] = [];
  if (before === null || before === undefined) {
    if (after === null || after === undefined) return out;
    if (isObject(after)) walk({}, after, '', 0, out);
    else out.push({ path: '', kind: 'added', after });
    return out;
  }
  if (after === null || after === undefined) {
    if (isObject(before)) walk(before, {}, '', 0, out);
    else out.push({ path: '', kind: 'removed', before });
    return out;
  }
  walk(before, after, '', 0, out);
  return out;
}

/** The last segment of a path without list indexes: `profile.fullName` and `roles[0].key` give `fullName` and `key`. */
export const leafName = (path: string) => path.replace(/\[\d+\]/g, '').split('.').filter(Boolean).pop() ?? '';

/** Text for one value in the diff table (strings as is, everything else as compact JSON). */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

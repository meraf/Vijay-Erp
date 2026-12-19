export type GroupState = 'all' | 'some' | 'none';

export function groupState(keys: readonly string[], selected: ReadonlySet<string>): GroupState {
  const n = keys.filter((k) => selected.has(k)).length;
  return n === 0 ? 'none' : n === keys.length ? 'all' : 'some';
}

/** Ticks or clears a whole group at once. Returns a new set. */
export function toggleGroup(selected: ReadonlySet<string>, keys: readonly string[], on: boolean): Set<string> {
  const next = new Set(selected);
  for (const key of keys) {
    if (on) next.add(key);
    else next.delete(key);
  }
  return next;
}

export function toggleKey(selected: ReadonlySet<string>, key: string, on: boolean): Set<string> {
  return toggleGroup(selected, [key], on);
}

export interface MatrixGroup { group: string; keys: string[] }

/** Keeps the groups and permissions that match the search text (group name, permission label or key, case-insensitive). */
export function filterGroups(groups: readonly MatrixGroup[], query: string, labelOf: (key: string) => string, groupLabel: (group: string) => string): MatrixGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups.map((g) => ({ ...g }));
  return groups
    .map((g) => (groupLabel(g.group).toLowerCase().includes(q) || g.group.includes(q) ? { ...g } : { group: g.group, keys: g.keys.filter((k) => k.includes(q) || labelOf(k).toLowerCase().includes(q)) }))
    .filter((g) => g.keys.length > 0);
}

/** How many permissions differ between the saved set and the edited set. */
export function changeCount(saved: ReadonlySet<string>, edited: ReadonlySet<string>): number {
  let n = 0;
  for (const k of edited) if (!saved.has(k)) n++;
  for (const k of saved) if (!edited.has(k)) n++;
  return n;
}

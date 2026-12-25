/** Pure logic of the reports hub: search, favourites, grouping and "download again". */

export interface HubReport { id: string; title: string; group: string; groupLabel: string }
export interface RecentExport { id: string; reportId: string; format: 'xlsx' | 'csv' | 'pdf'; at: string; filters: Record<string, string> }

const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase();

/** Every word typed must appear in the report title or its group name. Favourites are listed once, on top. */
export function arrangeReports(items: readonly HubReport[], favourites: readonly string[], search: string) {
  const words = fold(search).split(/\s+/).filter(Boolean);
  const found = items.filter((i) => {
    const text = fold(`${i.title} ${i.groupLabel}`);
    return words.every((w) => text.includes(w));
  });
  const starred = new Set(favourites);
  const groups = new Map<string, HubReport[]>();
  for (const item of found) if (!starred.has(item.id)) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  return { total: found.length, favourites: found.filter((i) => starred.has(i.id)), groups: [...groups] };
}

/** An audit row of action `report.export`; null when the report is gone, no longer allowed or the row is malformed. */
export function toRecentExport(
  row: { id: string; at: string | Date; entity_id: string | null; summary: unknown },
  allowed: (reportId: string) => boolean,
): RecentExport | null {
  const summary = (row.summary ?? {}) as { format?: unknown; filters?: Record<string, unknown>; locale?: unknown };
  const { format } = summary;
  if (!row.entity_id || !allowed(row.entity_id) || (format !== 'xlsx' && format !== 'csv' && format !== 'pdf')) return null;
  const filters = Object.fromEntries(Object.entries(summary.filters ?? {}).map(([k, v]) => [k, String(v)]));
  if (typeof summary.locale === 'string') filters.locale = summary.locale;
  return { id: row.id, reportId: row.entity_id, format, at: new Date(row.at).toISOString(), filters };
}

export interface SearchHit {
  id: string;
  group: string;
  title: string;
  keywords?: readonly string[];
  permission?: string;
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase().trim();

function score(hit: SearchHit, query: string): number {
  const title = fold(hit.title);
  if (title === query) return 4;
  if (title.startsWith(query)) return 3;
  if (title.split(/\s+/).some((word) => word.startsWith(query))) return 2;
  return [title, ...(hit.keywords ?? []).map(fold)].some((text) => text.includes(query)) ? 1 : 0;
}

export function rankHits<H extends SearchHit>(hits: readonly H[], query: string, granted: ReadonlySet<string>, perGroup = 5): H[] {
  const q = fold(query);
  if (!q) return [];
  const counts = new Map<string, number>();
  return hits
    .filter((hit) => !hit.permission || granted.has(hit.permission))
    .map((hit) => ({ hit, value: score(hit, q) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value || a.hit.title.localeCompare(b.hit.title))
    .filter(({ hit }) => {
      const used = counts.get(hit.group) ?? 0;
      counts.set(hit.group, used + 1);
      return used < perGroup;
    })
    .map((entry) => entry.hit);
}

/** Queries all providers in parallel. A failing provider is counted, not thrown, so the rest still show. */
export async function searchAll<H extends SearchHit>(
  providers: readonly ((query: string) => Promise<readonly H[]>)[],
  query: string,
  granted: ReadonlySet<string>,
): Promise<{ hits: H[]; failed: number }> {
  const results = await Promise.allSettled(providers.map(async (provider) => provider(query)));
  const found = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
  return { hits: rankHits(found, query, granted), failed: results.filter((r) => r.status === 'rejected').length };
}

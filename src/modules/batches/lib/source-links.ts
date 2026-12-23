/**
 * Where a record that created or used stock can be opened. `source_type` / `source_id` are stored on movements and lots;
 * the pages behind them arrive in other chapters, so a link is given only when its route exists.
 */
interface SourceKind { route: string; href(id: string): string }

const KINDS: Record<string, SourceKind> = {
  weighbridge_transaction: { route: '/weighbridge/transactions/[id]', href: (id) => `/weighbridge/transactions/${encodeURIComponent(id)}` },
  production_batch: { route: '/batches/[id]', href: (id) => `/batches/${encodeURIComponent(id)}` },
  stock_count: { route: '/inventory/counts/[id]', href: (id) => `/inventory/counts/${encodeURIComponent(id)}` },
};

export const KNOWN_SOURCE_TYPES = Object.keys(KINDS);

/**
 * The href for a source reference, or null when the type is unknown.
 * Pass `existingRoutes` (the route patterns the running app really has, e.g. '/weighbridge/transactions/[id]')
 * to get null for pages that do not exist yet; without it the href is returned as is.
 */
export function resolveSourceLink(type: string | null | undefined, id: string | null | undefined, existingRoutes?: readonly string[]): string | null {
  if (!type || !id) return null;
  const kind = Object.hasOwn(KINDS, type) ? KINDS[type] : undefined;
  if (!kind) return null;
  if (existingRoutes && !existingRoutes.includes(kind.route)) return null;
  return kind.href(id);
}

/**
 * Which unread notifications deserve a desktop pop-up. The first answer only records what is already there, so
 * opening the app never replays old alerts.
 */
export function freshRows<R extends { id: string; read: boolean }>(seen: ReadonlySet<string> | null, rows: readonly R[]) {
  const next = new Set(seen ?? []);
  const show = seen ? rows.filter((r) => !r.read && !seen.has(r.id)) : [];
  for (const r of rows) next.add(r.id);
  return { show, seen: next };
}

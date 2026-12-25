import { rankHits, type SearchHit } from '../../dashboard/lib/search';

export const ACTIONS = [
  { id: 'new-visit', labelKey: 'search.actions.newVisit', href: '/weighbridge/gate', permission: 'weighbridge.operate' },
  { id: 'receive-goods', labelKey: 'search.actions.receive', href: '/inventory/receive', permission: 'inventory.receive' },
] as const;

export const allowedActions = (user: { isAdmin: boolean; permissions: readonly string[] }) =>
  ACTIONS.filter((a) => user.isAdmin || user.permissions.includes(a.permission));

/** Callers pass only commands the user may run. An empty query lists actions and pages. */
export function matchCommands<C extends SearchHit>(commands: readonly C[], query: string): C[] {
  if (!query.trim()) return commands.filter((c) => c.group === 'actions' || c.group === 'pages');
  return rankHits(commands, query, new Set(), 8);
}

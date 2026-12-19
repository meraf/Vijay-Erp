import type { NavGroup, NavItem } from '@/lib/registry-types';

export interface NavUser { isAdmin: boolean; permissions: readonly string[]; roles: readonly string[] }

export const NAV_GROUP_ORDER: readonly NavGroup[] = ['operations', 'production', 'quality', 'people', 'reports', 'administration'];

const canSee = (user: NavUser, item: NavItem) => !item.permission || user.isAdmin || user.permissions.includes(item.permission);

/** Items the user may open, in registry order (order, then id). A user never gets a link to a page they cannot open. */
export function visibleNav(items: readonly NavItem[], user: NavUser): NavItem[] {
  return items.filter((i) => canSee(user, i)).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export interface NavSection { group: NavGroup; items: NavItem[] }

export function groupNav(items: readonly NavItem[]): NavSection[] {
  return NAV_GROUP_ORDER.map((group) => ({ group, items: items.filter((i) => i.group === group) })).filter((s) => s.items.length > 0);
}

/** Path without locale prefix and query. */
export const stripLocale = (pathname: string, locales: readonly string[]): string => {
  const [, first, ...rest] = pathname.split('/');
  const path = first && locales.includes(first) ? `/${rest.join('/')}` : pathname;
  return path.length > 1 ? path.replace(/\/+$/, '') : path || '/';
};

/** The longest nav href that equals the path or is a parent of it; only that item is highlighted. */
export function activeHref(path: string, items: readonly NavItem[]): string | null {
  let best: string | null = null;
  for (const { href } of items) {
    if ((path === href || path.startsWith(`${href}/`)) && (!best || href.length > best.length)) best = href;
  }
  return best;
}

/** Destinations shown first on the phone bar, by senior-most role. Ids are matched against `href`. */
const QUICK: Record<string, readonly string[]> = {
  admin: ['/dashboard', '/weighbridge', '/inventory/stock', '/batches'],
  manager: ['/dashboard', '/weighbridge', '/inventory/stock', '/reports'],
  supervisor: ['/dashboard', '/weighbridge', '/inventory/stock', '/batches'],
  store_keeper: ['/inventory/stock', '/inventory/receipts', '/inventory/dispatches', '/inventory/counts'],
  weighbridge_operator: ['/weighbridge', '/weighbridge/on-site', '/weighbridge/transactions', '/inventory/stock'],
  production: ['/batches', '/batches/issues', '/batches/output', '/inventory/stock'],
  quality_technician: ['/quality/inspections', '/quality/samples', '/batches', '/reports'],
  qc_manager: ['/quality/approvals', '/quality/inspections', '/quality/certificates', '/batches'],
  hr: ['/attendance', '/employees', '/payroll', '/reports'],
  auditor: ['/audit', '/reports', '/dashboard', '/inventory/stock'],
};
const ROLE_ORDER = ['admin', 'manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor'];

/**
 * Up to `max` bottom-bar items from the visible nav: the role's preferred destinations that exist, topped up with
 * the first remaining items. The phone bar adds its own "More" button after these.
 */
export function quickBar(visible: readonly NavItem[], roles: readonly string[], max = 4): NavItem[] {
  const role = ROLE_ORDER.find((r) => roles.includes(r));
  const picked: NavItem[] = [];
  for (const href of role ? QUICK[role]! : []) {
    const item = visible.find((i) => i.href === href);
    if (item && picked.length < max) picked.push(item);
  }
  for (const item of visible) if (picked.length < max && !picked.includes(item)) picked.push(item);
  return picked;
}

export interface Trail { label: string; href?: string }

/** Breadcrumb from the nav: group, then the item whose href is the longest parent of the path. */
export function breadcrumbFor(path: string, items: readonly NavItem[]): { group: NavGroup; item: NavItem } | null {
  const href = activeHref(path, items);
  const item = items.find((i) => i.href === href);
  return item ? { group: item.group, item } : null;
}

export const COLLAPSE_KEY = 'rebar.sidebar.collapsed';
export const parseCollapsed = (raw: string | null | undefined) => raw === '1';

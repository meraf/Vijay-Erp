import type { NavItem } from '@/lib/registry-types';

/** Document number formats under Administration. */
export const nav: NavItem[] = [
  { id: 'numbering', labelKey: 'numbering.nav.title', href: '/settings/numbering', icon: 'Hash', group: 'administration', order: 43, permission: 'settings.view' },
];

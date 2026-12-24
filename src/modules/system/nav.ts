import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'system', labelKey: 'nav.system', href: '/system', icon: 'Activity', group: 'administration', order: 94, permission: 'system.view' },
];

import type { NavItem } from '@/lib/registry-types';

/** Dashboard: the home page for admin, manager, supervisor and auditor-type roles. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', href: '/dashboard', icon: 'LayoutDashboard', group: 'operations', order: 0, permission: 'dashboard.view' },
];

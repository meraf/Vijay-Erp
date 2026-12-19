import type { NavItem } from '@/lib/registry-types';

/** Reports index; each report is checked against its own permission. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'reports', labelKey: 'nav.reports', href: '/reports', icon: 'FileBarChart', group: 'reports', order: 10, permission: 'reports.view' },
];

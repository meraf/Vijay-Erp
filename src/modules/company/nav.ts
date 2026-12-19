import type { NavItem } from '@/lib/registry-types';

/** Company profile entry under Administration. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'company', labelKey: 'nav.company', href: '/settings/company', icon: 'Building2', group: 'administration', order: 41, permission: 'settings.view' },
];

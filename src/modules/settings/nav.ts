import type { NavItem } from '@/lib/registry-types';

/** Administration entry for the Settings screen. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'settings', labelKey: 'nav.settings', href: '/settings', icon: 'Settings', group: 'administration', order: 40, permission: 'settings.view' },
];

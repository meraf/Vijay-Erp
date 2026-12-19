import type { NavItem } from '@/lib/registry-types';

/** The setup checklist, first entry of Administration. Admin and manager hold `settings.view`. */
export const nav: NavItem[] = [
  { id: 'setup-assistant', labelKey: 'setup.nav.title', href: '/setup-assistant', icon: 'ListChecks', group: 'administration', order: 1, permission: 'settings.view' },
];

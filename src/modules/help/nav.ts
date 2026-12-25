import type { NavItem } from '@/lib/registry-types';

/** Help is open to every signed-in user; the page filters its topics. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [{ id: 'help', labelKey: 'nav.help', href: '/help', icon: 'CircleHelp', group: 'reports', order: 90 }];

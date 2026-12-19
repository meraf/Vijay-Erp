import type { NavItem } from '@/lib/registry-types';

/** Administration entries. The profile page needs no permission and is reached from the user menu. Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'users', labelKey: 'nav.users', href: '/admin/users', icon: 'Users', group: 'administration', order: 10, permission: 'users.view' },
  { id: 'roles', labelKey: 'nav.roles', href: '/admin/roles', icon: 'ShieldCheck', group: 'administration', order: 20, permission: 'roles.view' },
];

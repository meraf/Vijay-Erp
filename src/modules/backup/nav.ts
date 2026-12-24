import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'backups', labelKey: 'nav.backups', href: '/system/backups', icon: 'DatabaseBackup', group: 'administration', order: 95, permission: 'system.backup' },
];

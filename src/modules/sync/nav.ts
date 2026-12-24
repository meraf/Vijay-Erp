import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'sync-head-office', labelKey: 'nav.syncHeadOffice', href: '/sync', icon: 'RefreshCw', group: 'administration', order: 90, permission: 'sync.view' },
];

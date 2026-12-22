import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'weighbridge-on-site', labelKey: 'weighbridge.nav.onSite', href: '/weighbridge/on-site', icon: 'Truck', group: 'operations', order: 2, permission: 'weighbridge.view' },
  { id: 'weighbridge-transactions', labelKey: 'weighbridge.nav.transactions', href: '/weighbridge/transactions', icon: 'ClipboardList', group: 'operations', order: 3, permission: 'weighbridge.view' },
];

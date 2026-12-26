import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'weighbridge-console', labelKey: 'weighbridge.nav.console', href: '/weighbridge/gate', icon: 'Scale', group: 'operations', order: 1, permission: 'weighbridge.operate' },
  { id: 'weighbridge-on-site', labelKey: 'weighbridge.nav.onSite', href: '/weighbridge/on-site', icon: 'Truck', group: 'operations', order: 2, permission: 'weighbridge.view' },
  { id: 'weighbridge-transactions', labelKey: 'weighbridge.nav.transactions', href: '/weighbridge/transactions', icon: 'ClipboardList', group: 'operations', order: 3, permission: 'weighbridge.view' },
  { id: 'weighbridge-vehicles', labelKey: 'weighbridge.nav.vehicles', href: '/weighbridge/vehicles', icon: 'Car', group: 'operations', order: 6, permission: 'weighbridge.view' },
  { id: 'weighbridge-drivers', labelKey: 'weighbridge.nav.drivers', href: '/weighbridge/drivers', icon: 'Contact', group: 'operations', order: 7, permission: 'weighbridge.view' },
  { id: 'weighbridge-history', labelKey: 'wb_history.nav', href: '/weighbridge/history', icon: 'Archive', group: 'operations', order: 4, permission: 'weighbridge.reports' },
  { id: 'weighbridge-integrity', labelKey: 'wb_report.nav', href: '/weighbridge/integrity', icon: 'ShieldCheck', group: 'operations', order: 5, permission: 'weighbridge.integrity' },
];

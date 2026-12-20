import type { NavItem } from '@/lib/registry-types';

/** Inventory group. Each entry needs `inventory.view`; buttons on the pages check the write permissions themselves. */
export const nav: NavItem[] = [
  { id: 'inventory-stock', labelKey: 'nav.inventoryStock', href: '/inventory/stock', icon: 'Boxes', group: 'operations', order: 10, permission: 'inventory.view' },
  { id: 'inventory-receive', labelKey: 'nav.inventoryReceive', href: '/inventory/receive', icon: 'PackagePlus', group: 'operations', order: 11, permission: 'inventory.receive' },
  { id: 'inventory-dispatch', labelKey: 'nav.inventoryDispatch', href: '/inventory/dispatch', icon: 'Truck', group: 'operations', order: 12, permission: 'inventory.dispatch' },
  { id: 'inventory-adjust', labelKey: 'nav.inventoryAdjust', href: '/inventory/adjust', icon: 'SlidersHorizontal', group: 'operations', order: 13, permission: 'inventory.adjust' },
  { id: 'inventory-counts', labelKey: 'nav.inventoryCounts', href: '/inventory/counts', icon: 'ClipboardCheck', group: 'operations', order: 14, permission: 'inventory.view' },
  { id: 'inventory-alerts', labelKey: 'nav.inventoryAlerts', href: '/inventory/alerts', icon: 'BellRing', group: 'operations', order: 15, permission: 'inventory.view' },
];

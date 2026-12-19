import type { NavItem } from '@/lib/registry-types';

/** Master data lives under Administration. Every item needs `masterdata.view`; write buttons check `masterdata.manage` themselves. */
export const nav: NavItem[] = [
  { id: 'masterdata-items', labelKey: 'nav.masterdataItems', href: '/masterdata/items', icon: 'Package', group: 'administration', order: 40, permission: 'masterdata.view' },
  { id: 'masterdata-parties', labelKey: 'nav.masterdataParties', href: '/masterdata/parties', icon: 'Handshake', group: 'administration', order: 41, permission: 'masterdata.view' },
  { id: 'masterdata-units', labelKey: 'nav.masterdataUnits', href: '/masterdata/units', icon: 'Ruler', group: 'administration', order: 42, permission: 'masterdata.view' },
];

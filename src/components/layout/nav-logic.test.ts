import { describe, expect, it } from 'vitest';
import type { NavItem } from '@/lib/registry-types';
import { activeHref, breadcrumbFor, groupNav, parseCollapsed, quickBar, stripLocale, visibleNav } from './nav-logic';

const item = (id: string, href: string, group: NavItem['group'], order: number, permission?: string): NavItem => ({ id, labelKey: `nav.${id}`, href, icon: 'Box', group, order, permission });
const ALL = [
  item('dash', '/dashboard', 'operations', 1, 'dashboard.view'),
  item('wb', '/weighbridge', 'operations', 2, 'weighbridge.view'),
  item('wbtx', '/weighbridge/transactions', 'operations', 3, 'weighbridge.view'),
  item('stock', '/inventory/stock', 'operations', 4, 'inventory.view'),
  item('qa', '/quality/approvals', 'quality', 1, 'quality.approve'),
  item('audit', '/audit', 'administration', 1, 'audit.view'),
];
const operator = { isAdmin: false, roles: ['weighbridge_operator'], permissions: ['weighbridge.view', 'inventory.view'] };

describe('nav logic', () => {
  it('hides items without permission, admin sees all', () => {
    expect(visibleNav(ALL, operator).map((i) => i.id)).toEqual(['wb', 'wbtx', 'stock']);
    expect(visibleNav(ALL, { isAdmin: true, roles: ['admin'], permissions: [] })).toHaveLength(6);
  });
  it('groups in fixed order and drops empty groups', () => {
    expect(groupNav(ALL).map((s) => s.group)).toEqual(['operations', 'quality', 'administration']);
  });
  it('strips the locale prefix', () => {
    expect(stripLocale('/am/weighbridge/', ['en', 'am'])).toBe('/weighbridge');
    expect(stripLocale('/en', ['en', 'am'])).toBe('/');
  });
  it('highlights only the longest matching item', () => {
    expect(activeHref('/weighbridge/transactions/12', ALL)).toBe('/weighbridge/transactions');
    expect(activeHref('/weighbridge', ALL)).toBe('/weighbridge');
    expect(activeHref('/weighbridgex', ALL)).toBeNull();
  });
  it('quick bar follows the role and tops up', () => {
    const v = visibleNav(ALL, operator);
    expect(quickBar(v, operator.roles).map((i) => i.href)).toEqual(['/weighbridge', '/weighbridge/transactions', '/inventory/stock']);
    expect(quickBar(visibleNav(ALL, { isAdmin: true, roles: ['admin'], permissions: [] }), ['admin'])).toHaveLength(4);
  });
  it('breadcrumb and collapsed flag', () => {
    expect(breadcrumbFor('/audit/x', ALL)?.group).toBe('administration');
    expect(breadcrumbFor('/nothing', ALL)).toBeNull();
    expect(parseCollapsed('1')).toBe(true);
    expect(parseCollapsed(null)).toBe(false);
  });
});

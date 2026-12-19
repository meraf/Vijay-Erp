import { describe, expect, it } from 'vitest';
import { actionMessageKey } from '../audit/lib/action-name';
import { markReadBody, notificationListQuery } from './lib/notification-schemas';
import { badgeText, isMessageKey, messageValues, safeLink, trimQuantity } from './lib/notification-view';

describe('notification view logic', () => {
  it('builds the low-stock values: name in the reader language, quantities without trailing zeros', () => {
    const params = { itemId: 'x', code: 'RM-1', names: { en: 'Billet', hi: 'बिलेट', am: '', om: 'Biletii' }, onHand: '9.500', min: '10.000', unit: 'kg' };
    expect(messageValues(params, 'hi')).toMatchObject({ name: 'बिलेट', onHand: '9.5', min: '10', unit: 'kg' });
    expect(messageValues(params, 'am').name).toBe('Billet');
    expect(messageValues(params, 'om').name).toBe('Biletii');
  });
  it('keeps a given name and drops nested values', () => {
    expect(messageValues({ name: 'A', names: { en: 'B' }, deep: { x: 1 } }, 'en')).toEqual({ name: 'A' });
    expect(messageValues(null, 'en')).toEqual({});
  });
  it('trims decimal text only', () => {
    expect(trimQuantity('10.000')).toBe('10');
    expect(trimQuantity('0.250')).toBe('0.25');
    expect(trimQuantity('100')).toBe('100');
    expect(trimQuantity('A-1.0x')).toBe('A-1.0x');
  });
  it('allows only in-app links', () => {
    expect(safeLink('/inventory/stock?item=1')).toBe('/inventory/stock?item=1');
    for (const bad of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/a\\b', '', null, undefined, '/x\ny']) expect(safeLink(bad as never)).toBeNull();
  });
  it('shows 99+ on the badge', () => {
    expect([badgeText(0), badgeText(7), badgeText(99), badgeText(100), badgeText(-3)]).toEqual(['0', '7', '99', '99+', '0']);
  });
  it('looks up dotted message keys only', () => {
    expect(isMessageKey('inventory.alerts.lowStockTitle')).toBe(true);
    expect(isMessageKey('nodots')).toBe(false);
    expect(isMessageKey('a.b c')).toBe(false);
  });
  it('turns audit action names into message keys', () => {
    expect(actionMessageKey('inventory.movement.post')).toBe('inventory_movement_post');
    expect(actionMessageKey('auth.account_locked')).toBe('auth_account_locked');
  });
});

describe('notification request schemas', () => {
  it('applies defaults and rejects bad values', () => {
    expect(notificationListQuery.parse({ status: '', severity: '' })).toEqual({ status: 'all', severity: undefined, page: 1, pageSize: 25 });
    expect(notificationListQuery.safeParse({ severity: 'fatal' }).success).toBe(false);
    expect(notificationListQuery.safeParse({ pageSize: '500' }).success).toBe(false);
    expect(notificationListQuery.parse({ status: 'unread', page: '2' }).page).toBe(2);
  });
  it('needs 1 to 100 uuids to mark read', () => {
    expect(markReadBody.safeParse({ ids: [] }).success).toBe(false);
    expect(markReadBody.safeParse({ ids: ['nope'] }).success).toBe(false);
    expect(markReadBody.safeParse({ ids: ['0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'] }).success).toBe(true);
  });
});

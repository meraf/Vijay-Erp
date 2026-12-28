import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freshRows } from './lib/desktop';
import { DEFAULT_KEYS, plantPreferences, preferencesBody } from './lib/preference-schema';
import { isListed, isQuiet, showsDesktop } from './lib/preferences';
import { NOTIFICATION_TYPES, offeredTypes } from './lib/types';
import { settings } from './settings';

const ok = { mutedTypes: [], desktop: true, quietFrom: '22:00', quietTo: '06:00' };

describe('notification preferences', () => {
  it('validates the form', () => {
    expect(preferencesBody.safeParse(ok).success).toBe(true);
    expect(preferencesBody.safeParse({ ...ok, quietTo: '' }).error?.issues[0]?.message).toBe('quiet_pair');
    expect(preferencesBody.safeParse({ ...ok, quietTo: '22:00' }).error?.issues[0]?.message).toBe('quiet_same');
    expect(preferencesBody.safeParse({ ...ok, quietTo: '24:00' }).success).toBe(false);
    expect(preferencesBody.safeParse({ ...ok, mutedTypes: ['anything.else'] }).success).toBe(false);
  });

  it('reads the plant defaults and drops half a quiet range', () => {
    const prefs = plantPreferences({ [DEFAULT_KEYS.desktop]: true, [DEFAULT_KEYS.muted]: 'low_stock, nope', [DEFAULT_KEYS.quietFrom]: '20:00', [DEFAULT_KEYS.quietTo]: '' });
    expect(prefs).toEqual({ desktop: true, mutedTypes: ['inventory.alerts.lowStockTitle'] });
    expect(plantPreferences({})).toEqual({ desktop: false, mutedTypes: [] });
  });

  it('honours mute and quiet hours across midnight in plant time', () => {
    const prefs = { ...ok, mutedTypes: ['inventory.alerts.lowStockTitle'] };
    const night = new Date('2026-12-27T20:00:00Z'); // 23:00 in Addis Ababa
    const noon = new Date('2026-12-27T09:00:00Z');
    expect(isListed(prefs, 'inventory.alerts.lowStockTitle')).toBe(false);
    expect(isQuiet(prefs, night, 'Africa/Addis_Ababa')).toBe(true);
    expect(showsDesktop(prefs, 'quality.notify.failedTitle', night, 'Africa/Addis_Ababa')).toBe(false);
    expect(showsDesktop(prefs, 'quality.notify.failedTitle', noon, 'Africa/Addis_Ababa')).toBe(true);
  });

  it('pops up only what arrived after the first look', () => {
    const rows = [{ id: 'a', read: false }];
    const first = freshRows(null, rows);
    expect(first.show).toEqual([]);
    const second = freshRows(first.seen, [...rows, { id: 'b', read: false }, { id: 'c', read: true }]);
    expect(second.show.map((r) => r.id)).toEqual(['b']);
  });

  it('offers the types of the role plus anything already received', () => {
    expect(offeredTypes(() => false, [])).toEqual([]);
    expect(offeredTypes((p) => p === 'quality.view', []).map((t) => t.id)).toEqual(['quality_failed']);
    expect(offeredTypes(() => false, ['inventory.alerts.lowStockTitle']).map((t) => t.id)).toEqual(['low_stock']);
  });

  it('has valid setting defaults and names for every type in four languages', () => {
    for (const s of settings) expect(s.schema.safeParse(s.default).success, s.key).toBe(true);
    for (const locale of ['en', 'hi', 'am', 'om']) {
      const { types } = JSON.parse(readFileSync(`messages/${locale}/notifications.json`, 'utf8'));
      for (const t of NOTIFICATION_TYPES) expect(types[t.id]?.label && types[t.id]?.description, `${locale} ${t.id}`).toBeTruthy();
    }
  });
});

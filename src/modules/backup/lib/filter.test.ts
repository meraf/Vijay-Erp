import { describe, expect, it } from 'vitest';
import { exemptFromMaintenance, maintenanceOn } from '@/lib/api/maintenance';
import { filterBackups, isOverdue, stateOf } from './filter';

const item = (day: string, extra = {}) => ({
  name: `rebar-202601${day}T020000Z.rbk`, size: 1, createdAt: `2026-01-${day}T02:00:00Z`, verifiedAt: null, damaged: false, offsite: null, ...extra,
});

describe('backup list', () => {
  const items = [item('03', { damaged: true }), item('02', { verifiedAt: '2026-01-02T03:00:00Z' }), item('01')];
  it('names the state', () => expect(items.map(stateOf)).toEqual(['damaged', 'verified', 'unchecked']));
  it('searches by date and filters by state', () => {
    expect(filterBackups(items, '2026-01-02', 'all')).toHaveLength(1);
    expect(filterBackups(items, '', 'damaged')).toHaveLength(1);
    expect(filterBackups(items, 'nothing', 'all')).toHaveLength(0);
  });
  it('flags a missed nightly run, ignoring damaged files', () => {
    expect(isOverdue(items, Date.parse('2026-01-03T10:00:00Z'))).toBe(false);
    expect(isOverdue(items, Date.parse('2026-01-03T15:00:00Z'))).toBe(true);
    expect(isOverdue([], 0)).toBe(true);
  });
});

describe('maintenance mode', () => {
  it('keeps sign-in and the switch itself open', () => {
    expect(exemptFromMaintenance('/api/auth/login')).toBe(true);
    expect(exemptFromMaintenance('/api/system/maintenance')).toBe(true);
    expect(exemptFromMaintenance('/api/inventory/receive')).toBe(false);
  });
  it('reads the stored flag from either result shape', async () => {
    expect(await maintenanceOn({ execute: async () => [{ value: true }] })).toBe(true);
    expect(await maintenanceOn({ execute: async () => ({ rows: [] }) })).toBe(false);
    expect(await maintenanceOn({ execute: async () => { throw new Error('down'); } })).toBe(false);
  });
});

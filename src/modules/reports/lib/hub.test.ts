import { describe, expect, it } from 'vitest';
import { arrangeReports, toRecentExport } from './hub';

const items = [
  { id: 'a', title: 'Stock summary', group: 'inventory', groupLabel: 'Inventory' },
  { id: 'b', title: 'Stock movements', group: 'inventory', groupLabel: 'Inventory' },
  { id: 'c', title: 'የክብደት ታሪክ', group: 'weighbridge', groupLabel: 'ሚዛን' },
];

describe('arrangeReports', () => {
  it('groups, and lifts favourites out of their group', () => {
    const view = arrangeReports(items, ['b', 'gone'], '');
    expect(view.favourites.map((i) => i.id)).toEqual(['b']);
    expect(view.groups.map(([g, list]) => [g, list.map((i) => i.id)])).toEqual([['inventory', ['a']], ['weighbridge', ['c']]]);
  });
  it('matches every word against title and group, in any script', () => {
    expect(arrangeReports(items, [], 'inventory MOVE').total).toBe(1);
    expect(arrangeReports(items, [], 'ሚዛን').total).toBe(1);
    expect(arrangeReports(items, [], 'payroll').total).toBe(0);
  });
});

describe('toRecentExport', () => {
  const row = { id: '1', at: '2026-12-25 08:00:00+00', entity_id: 'a', summary: { format: 'pdf', filters: { lowOnly: true }, locale: 'am' } };
  it('rebuilds the download filters', () => {
    expect(toRecentExport(row, () => true)).toMatchObject({ reportId: 'a', format: 'pdf', at: '2026-12-25T08:00:00.000Z', filters: { lowOnly: 'true', locale: 'am' } });
  });
  it('drops reports the user may no longer open', () => {
    expect(toRecentExport(row, () => false)).toBeNull();
    expect(toRecentExport({ ...row, summary: null }, () => true)).toBeNull();
  });
});

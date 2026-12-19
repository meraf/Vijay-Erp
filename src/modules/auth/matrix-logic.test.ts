import { describe, expect, it } from 'vitest';
import { changeCount, filterGroups, groupState, toggleGroup, toggleKey } from './lib/matrix-logic';

const groups = [
  { group: 'users', keys: ['users.manage', 'users.view'] },
  { group: 'inventory', keys: ['inventory.receive', 'inventory.view'] },
];
const label = (key: string) => ({ 'users.view': 'View users', 'users.manage': 'Manage users', 'inventory.receive': 'Receive stock', 'inventory.view': 'View stock' })[key] ?? key;
const groupLabel = (g: string) => ({ users: 'Users', inventory: 'Inventory' })[g] ?? g;

describe('matrix logic', () => {
  it('reports the state of a group', () => {
    const keys = groups[0]!.keys;
    expect(groupState(keys, new Set())).toBe('none');
    expect(groupState(keys, new Set(['users.view']))).toBe('some');
    expect(groupState(keys, new Set(keys))).toBe('all');
  });
  it('ticks and clears a whole group without touching the others', () => {
    const start = new Set(['inventory.view']);
    const on = toggleGroup(start, groups[0]!.keys, true);
    expect([...on].sort()).toEqual(['inventory.view', 'users.manage', 'users.view']);
    expect([...toggleGroup(on, groups[0]!.keys, false)]).toEqual(['inventory.view']);
    expect(start.size).toBe(1);
  });
  it('toggles one key', () => {
    expect(toggleKey(new Set(), 'users.view', true).has('users.view')).toBe(true);
    expect(toggleKey(new Set(['users.view']), 'users.view', false).size).toBe(0);
  });
  it('filters by group name, permission label or key', () => {
    expect(filterGroups(groups, '', label, groupLabel)).toEqual(groups);
    expect(filterGroups(groups, 'inventory', label, groupLabel)).toEqual([groups[1]]);
    expect(filterGroups(groups, 'receive', label, groupLabel)).toEqual([{ group: 'inventory', keys: ['inventory.receive'] }]);
    expect(filterGroups(groups, 'MANAGE', label, groupLabel)).toEqual([{ group: 'users', keys: ['users.manage'] }]);
    expect(filterGroups(groups, 'zzz', label, groupLabel)).toEqual([]);
  });
  it('counts changes in both directions', () => {
    expect(changeCount(new Set(['a', 'b']), new Set(['b', 'c', 'd']))).toBe(3);
    expect(changeCount(new Set(['a']), new Set(['a']))).toBe(0);
  });
});

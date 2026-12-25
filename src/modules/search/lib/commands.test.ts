import { describe, expect, it } from 'vitest';
import { allowedActions, matchCommands } from './commands';

const list = [
  { id: 'a', group: 'actions', title: 'Receive goods' },
  { id: 't', group: 'theme', title: 'Dark theme' },
];

describe('command palette', () => {
  it('offers only permitted actions', () => {
    expect(allowedActions({ isAdmin: false, permissions: ['inventory.receive'] }).map((a) => a.id)).toEqual(['receive-goods']);
    expect(allowedActions({ isAdmin: true, permissions: [] })).toHaveLength(2);
  });
  it('hides switches until typed', () => {
    expect(matchCommands(list, '').map((c) => c.id)).toEqual(['a']);
    expect(matchCommands(list, 'dark').map((c) => c.id)).toEqual(['t']);
  });
});

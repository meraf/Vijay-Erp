import { describe, expect, it } from 'vitest';
import { above, backupLevel, worst } from './health';

const now = new Date('2026-12-25T12:00:00Z');

describe('health levels', () => {
  it('applies limits', () => expect([above(1, 2, 3), above(2, 2, 3), above(3, 2, 3)]).toEqual(['ok', 'warn', 'bad']));
  it('judges backups', () => {
    expect(backupLevel(null, false, now).level).toBe('bad');
    expect(backupLevel('2026-12-25T00:00:00Z', false, now).level).toBe('ok');
    expect(backupLevel('2026-12-25T00:00:00Z', true, now).level).toBe('warn');
    expect(backupLevel('2026-12-20T00:00:00Z', false, now).level).toBe('bad');
  });
  it('takes the worst level, ignoring off', () => expect(worst([{ id: 'disk', level: 'off', code: 'x' }])).toBe('ok'));
});

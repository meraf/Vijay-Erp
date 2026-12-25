import { describe, expect, it } from 'vitest';
import { roleGrants as auth } from './permissions';
import { roleGrants as wb } from '../weighbridge/permissions';
import { roleGrants as cam } from '../cameras/permissions';

const of = (role: string) => new Set([auth, wb, cam].flatMap((g) => g[role] ?? []));

describe('camera event writes (weighbridge.operate or cameras.configure)', () => {
  it('are closed to the auditor', () => {
    expect(of('auditor').has('weighbridge.operate')).toBe(false);
    expect(of('auditor').has('cameras.configure')).toBe(false);
  });
  it('stay open to the gate operator', () => expect(of('weighbridge_operator').has('weighbridge.operate')).toBe(true));
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ user: vi.fn(), open: vi.fn(), close: vi.fn(), list: vi.fn() }));
vi.mock('@/db/client', () => ({ db: {}, withTx: async (fn: (tx: unknown) => unknown) => fn({ execute: async () => [] }) }));
vi.mock('@/config/env', () => ({ serverEnv: () => ({ PUBLIC_BASE_URL: 'http://localhost:3000' }) }));
vi.mock('@/modules/auth/server/request-user', () => ({ userFromRequest: m.user }));
vi.mock('@/lib/api/idempotency', async (original) => ({ ...(await original<typeof import('@/lib/api/idempotency')>()), beginMutation: async () => ({ kind: 'run' }), storeResponse: async () => {}, releaseMutation: async () => {} }));
vi.mock('./server/transactions', () => ({ openTransaction: m.open, listTransactions: m.list }));
vi.mock('./server/close', () => ({ closeTransaction: m.close }));

import { roleGrants } from './permissions';
import { closeRoute, openRoute } from './server/routes';

const ID = '0192f2c4-7e3a-7b1c-8d4e-123456789abc';
const as = (role: string) => m.user.mockResolvedValue({ id: ID, username: role, fullName: role, locale: 'en', roles: [role], permissions: new Set(roleGrants[role]) });
const post = (body: unknown) => new Request('http://localhost:3000/api/weighbridge/x', { method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json', 'x-client-mutation-id': ID }, body: JSON.stringify(body) });
const close = () => closeRoute(post({ allocations: [] }), { params: Promise.resolve({ id: ID }) });

beforeEach(() => {
  vi.resetAllMocks();
  m.open.mockResolvedValue({});
  m.close.mockResolvedValue({});
});

describe('weighbridge routes: roles', () => {
  it('lets the operator close', async () => {
    as('weighbridge_operator');
    expect((await close()).status).toBe(200);
    expect(m.close.mock.calls[0]![1]).toMatchObject({ transactionId: ID });
  });
  it.each(['store_keeper', 'auditor'])('refuses writes by %s', async (role) => {
    as(role);
    expect((await close()).status).toBe(403);
    expect((await openRoute(post({}))).status).toBe(403);
    expect(m.close).not.toHaveBeenCalled();
    expect(m.open).not.toHaveBeenCalled();
  });
  it('gates cancel and override to supervisors and managers', () => {
    for (const p of ['weighbridge.cancel', 'weighbridge.override']) {
      expect(roleGrants.weighbridge_operator).not.toContain(p);
      expect(roleGrants.supervisor).toContain(p);
    }
  });
});

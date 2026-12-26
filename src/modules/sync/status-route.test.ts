import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/db/client', () => ({ db: {}, withTx: async (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock('@/modules/auth/server/request-user', () => ({
  userFromRequest: vi.fn().mockResolvedValue({ id: 'u1', fullName: 'Ada', roles: [], permissions: new Set(), mustChangePassword: true }),
}));
vi.mock('./server/status', () => ({ readOverview: vi.fn().mockRejectedValue(new Error('down')) }));

import { GET } from '@/app/api/sync/status/route';

const call = async () => (await GET(new Request('http://x/api/sync/status'))).json();
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/sync/status for a signed-in user', () => {
  it('needs no permission, even before the password change', async () => {
    expect(await call()).toMatchObject({ ok: true, data: { headOffice: 'not_configured' } });
  });
  it('says unreachable when the site cannot read its queue', async () => {
    vi.stubEnv('APP_ROLE', 'site');
    vi.stubEnv('SYNC_ENABLED', 'true');
    expect(await call()).toMatchObject({ ok: true, data: { headOffice: 'unreachable' } });
  });
});

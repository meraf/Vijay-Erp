import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ userFromRequest: vi.fn(), cleanup: vi.fn() }));
vi.mock('@/db/client', () => ({ db: { db: true }, withTx: async (fn: (tx: unknown) => unknown) => fn({ tx: true }) }));
vi.mock('@/config/env', () => ({ serverEnv: () => ({ PUBLIC_BASE_URL: 'http://localhost:3000', CRON_SECRET: 'a-long-cron-secret-1234' }) }));
vi.mock('@/modules/auth/server/request-user', () => ({ userFromRequest: mocks.userFromRequest }));
vi.mock('./cleanup', () => ({ cleanupAuthData: mocks.cleanup }));
vi.mock('./current', () => ({ setSessionCookie: vi.fn(), clearSessionCookie: vi.fn() }));
vi.mock('@/lib/api/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/api/rate-limit')>()), rateLimit: vi.fn().mockResolvedValue({ allowed: true, count: 1, remaining: 9, retryAfterSeconds: 1 }) }));

import { checkRoute, cleanupRoute, sessionRoute } from './routes';

const user = (roles: string[], permissions: string[]) => ({ id: 'u1', username: 'ada', fullName: 'Ada', locale: 'en', roles, permissions: new Set(permissions), mustChangePassword: false });
const get = (path: string, headers: Record<string, string> = {}) => new Request(`http://localhost:3000${path}`, { headers });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.cleanup.mockResolvedValue({ sessionsDeleted: 2, rateLimitsDeleted: 1, idempotencyDeleted: 0 });
});

describe('GET /api/auth/check (permission gate)', () => {
  it('answers 200 for admin and 403 for a user without the permission', async () => {
    mocks.userFromRequest.mockResolvedValue(user(['admin'], []));
    const ok = await checkRoute(get('/api/auth/check?permission=users.manage'));
    expect(ok.status).toBe(200);
    expect((await ok.json()).data).toEqual({ permission: 'users.manage', granted: true });
    mocks.userFromRequest.mockResolvedValue(user(['store_keeper'], ['inventory.view']));
    const denied = await checkRoute(get('/api/auth/check?permission=users.manage'));
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toEqual({ code: 'forbidden', params: { permission: 'users.manage' } });
  });
  it('answers 401 without a session and 4xx for a malformed key', async () => {
    mocks.userFromRequest.mockResolvedValue(null);
    expect((await checkRoute(get('/api/auth/check?permission=users.manage'))).status).toBe(401);
    mocks.userFromRequest.mockResolvedValue(user(['admin'], []));
    expect((await checkRoute(get('/api/auth/check?permission=%27%3B--'))).status).toBeGreaterThanOrEqual(400);
  });
});

describe('GET /api/auth/session', () => {
  it('returns the client user with permissions and the landing page', async () => {
    mocks.userFromRequest.mockResolvedValue(user(['store_keeper'], ['inventory.view']));
    const res = await sessionRoute(get('/api/auth/session'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.user).toMatchObject({ username: 'ada', isAdmin: false, permissions: ['inventory.view'] });
  });
});

describe('/api/auth/cleanup', () => {
  it('runs with the right secret', async () => {
    const res = await cleanupRoute(get('/api/auth/cleanup', { authorization: 'Bearer a-long-cron-secret-1234' }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ sessionsDeleted: 2, rateLimitsDeleted: 1, idempotencyDeleted: 0 });
  });
  it('answers 401 with a wrong or missing secret and does nothing', async () => {
    expect((await cleanupRoute(get('/api/auth/cleanup'))).status).toBe(401);
    expect((await cleanupRoute(get('/api/auth/cleanup', { authorization: 'Bearer wrong' }))).status).toBe(401);
    expect(mocks.cleanup).not.toHaveBeenCalled();
  });
});

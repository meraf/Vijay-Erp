import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { InventoryError } from '@/modules/inventory/lib/types';

const mocks = vi.hoisted(() => ({
  userFromRequest: vi.fn(), beginMutation: vi.fn(), storeResponse: vi.fn(), releaseMutation: vi.fn(), rateLimit: vi.fn(),
}));
vi.mock('@/db/client', () => ({ db: { db: true }, withTx: async (fn: (tx: unknown) => unknown) => fn({ tx: true }) }));
vi.mock('@/config/env', () => ({ serverEnv: () => ({ PUBLIC_BASE_URL: 'http://localhost:3000' }) }));
vi.mock('@/modules/auth/server/request-user', () => ({ userFromRequest: mocks.userFromRequest }));
vi.mock('./idempotency', async (original) => ({ ...(await original<typeof import('./idempotency')>()), beginMutation: mocks.beginMutation, storeResponse: mocks.storeResponse, releaseMutation: mocks.releaseMutation }));
vi.mock('./rate-limit', async (original) => ({ ...(await original<typeof import('./rate-limit')>()), rateLimit: mocks.rateLimit }));

import { apiRoute } from './route';

const user = { id: 'u1', username: 'ada', fullName: 'Ada', locale: 'en', roles: ['store_keeper'], permissions: new Set(['inventory.view']), mustChangePassword: false };
const MID = '0192f2c4-7e3a-7b1c-8d4e-123456789abc';
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost:3000/api/t', { method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const get = (path = '/api/t') => new Request(`http://localhost:3000${path}`);

const body = () => z.object({ qty: z.string() });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.userFromRequest.mockResolvedValue(user);
  mocks.rateLimit.mockResolvedValue({ allowed: true, count: 1, remaining: 9, retryAfterSeconds: 30 });
  mocks.beginMutation.mockResolvedValue({ kind: 'run' });
});

describe('apiRoute: access', () => {
  it('answers 401 without a session', async () => {
    mocks.userFromRequest.mockResolvedValue(null);
    const res = await apiRoute({}, async () => 1)(get());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: { code: 'unauthorized', params: {} } });
  });
  it('answers 403 with the missing permission', async () => {
    const res = await apiRoute({ permission: 'inventory.adjust' }, async () => 1)(get());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: { code: 'forbidden', params: { permission: 'inventory.adjust' } } });
  });
  it('accepts anyOf and gives admin everything', async () => {
    expect((await apiRoute({ anyOf: ['x.y', 'inventory.view'] }, async () => 1)(get())).status).toBe(200);
    mocks.userFromRequest.mockResolvedValue({ ...user, roles: ['admin'], permissions: new Set() });
    expect((await apiRoute({ permission: 'anything.at_all' }, async () => 1)(get())).status).toBe(200);
  });
  it('blocks a user who must change the password, except on routes that allow it', async () => {
    mocks.userFromRequest.mockResolvedValue({ ...user, mustChangePassword: true });
    expect((await apiRoute({}, async () => 1)(get())).status).toBe(403);
    expect((await apiRoute({ allowPasswordChange: true }, async () => 1)(get())).status).toBe(200);
  });
  it('rejects cross-site writes', async () => {
    const res = await apiRoute({}, async () => 1)(post({}, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('forbidden_origin');
  });
  it('lets public routes run without a user and refuses a permission on them', async () => {
    mocks.userFromRequest.mockResolvedValue(null);
    expect((await apiRoute({ auth: 'public' }, async ({ user: u }) => u)(get())).status).toBe(200);
    expect(() => apiRoute({ auth: 'public', permission: 'x.y' }, async () => 1)).toThrow();
  });
  it('answers 429 with Retry-After', async () => {
    mocks.rateLimit.mockResolvedValue({ allowed: false, count: 11, remaining: 0, retryAfterSeconds: 7 });
    const res = await apiRoute({ rateLimit: { limit: 10, windowSeconds: 60 } }, async () => 1)(get());
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('7');
    expect((await res.json()).error.code).toBe('rate_limited');
  });
});

describe('apiRoute: input and answers', () => {
  it('validates and passes body, query and params to the handler', async () => {
    const route = apiRoute({ body: body(), query: z.object({ limit: z.coerce.number() }), params: z.object({ id: z.string() }) },
      async ({ body: b, query, params, actor }) => ({ qty: b.qty, limit: query.limit, id: params.id, can: actor.can('inventory.view'), label: actor.label }));
    const res = await route(post({ qty: '5.000' }, {}), { params: Promise.resolve({ id: 'abc' }) });
    // POST has no query in the url, so a missing limit is a 400:
    expect(res.status).toBe(400);
    const request = new Request('http://localhost:3000/api/t?limit=20', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: JSON.stringify({ qty: '5.000' }) });
    const ok = await route(request, { params: Promise.resolve({ id: 'abc' }) });
    expect(await ok.json()).toEqual({ ok: true, data: { qty: '5.000', limit: 20, id: 'abc', can: true, label: 'Ada' } });
  });
  it('answers 400 validation_failed with field paths only', async () => {
    const res = await apiRoute({ body: body() }, async () => 1)(post({ qty: 5 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: { code: 'validation_failed', params: { issues: [{ path: 'qty', code: 'invalid_type' }] } } });
  });
  it('answers 400 invalid_json and 413 payload_too_large', async () => {
    expect((await (await apiRoute({}, async () => 1)(post('{nope'))).json()).error.code).toBe('invalid_json');
    const big = await apiRoute({ maxBodyBytes: 10 }, async () => 1)(post({ text: 'x'.repeat(50) }));
    expect(big.status).toBe(413);
  });
  it('maps module errors to their code, params and status', async () => {
    const res = await apiRoute({}, async () => { throw new InventoryError('insufficient_stock', { item: 'A' }, 409); })(get());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: { code: 'insufficient_stock', params: { item: 'A' } } });
  });
  it('hides unexpected errors behind server_error', async () => {
    const res = await apiRoute({}, async () => { throw new Error('select * from users where password=hunter2'); })(get());
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('hunter2');
    expect(JSON.parse(text).error.code).toBe('server_error');
  });
  it('returns a Response from the handler untouched', async () => {
    const res = await apiRoute({}, async () => new Response('pdf', { status: 200, headers: { 'content-type': 'application/pdf' } }))(get());
    expect(res.headers.get('content-type')).toBe('application/pdf');
  });
  it('uses the success status given', async () => {
    expect((await apiRoute({ successStatus: 201 }, async () => ({ id: 1 }))(post({}))).status).toBe(201);
  });
});

describe('apiRoute: idempotency', () => {
  const headers = { 'x-client-mutation-id': MID };
  it('stores the success answer inside the transaction when withTx is on', async () => {
    const res = await apiRoute({ withTx: true }, async () => ({ n: 1 }))(post({}, headers));
    expect(res.status).toBe(200);
    expect(mocks.storeResponse).toHaveBeenCalledWith({ tx: true }, MID, 200, { ok: true, data: { n: 1 } });
  });
  it('stores the success answer after the call without withTx', async () => {
    await apiRoute({}, async () => ({ n: 1 }))(post({}, headers));
    expect(mocks.storeResponse).toHaveBeenCalledWith({ db: true }, MID, 200, { ok: true, data: { n: 1 } });
  });
  it('replays a stored answer without running the handler', async () => {
    mocks.beginMutation.mockResolvedValue({ kind: 'replay', status: 422, body: { ok: false, error: { code: 'insufficient_stock', params: {} } } });
    const handler = vi.fn();
    const res = await apiRoute({}, handler)(post({}, headers));
    expect(res.status).toBe(422);
    expect(res.headers.get('X-Idempotent-Replay')).toBe('true');
    expect(handler).not.toHaveBeenCalled();
  });
  it('answers 409 mutation_in_progress while the first request runs, and does not store it', async () => {
    mocks.beginMutation.mockResolvedValue({ kind: 'in_progress' });
    const res = await apiRoute({}, async () => 1)(post({}, headers));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('mutation_in_progress');
    expect(mocks.storeResponse).not.toHaveBeenCalled();
    expect(mocks.releaseMutation).not.toHaveBeenCalled();
  });
  it('answers 422 mutation_id_reused when the id belongs to a different request', async () => {
    mocks.beginMutation.mockResolvedValue({ kind: 'reused' });
    expect((await (await apiRoute({}, async () => 1)(post({}, headers))).json()).error.code).toBe('mutation_id_reused');
  });
  it('stores a business rejection but releases the claim on a server error', async () => {
    await apiRoute({}, async () => { throw new InventoryError('insufficient_stock', {}, 422); })(post({}, headers));
    expect(mocks.storeResponse).toHaveBeenCalledWith({ db: true }, MID, 422, { ok: false, error: { code: 'insufficient_stock', params: {} } });
    vi.clearAllMocks();
    mocks.beginMutation.mockResolvedValue({ kind: 'run' });
    await apiRoute({}, async () => { throw new Error('db down'); })(post({}, headers));
    expect(mocks.storeResponse).not.toHaveBeenCalled();
    expect(mocks.releaseMutation).toHaveBeenCalledWith({ db: true }, MID);
  });
  it('rejects a malformed id and ignores the header on reads', async () => {
    const res = await apiRoute({}, async () => 1)(post({}, { 'x-client-mutation-id': 'nope' }));
    expect((await res.json()).error.code).toBe('invalid_mutation_id');
    await apiRoute({}, async () => 1)(new Request('http://localhost:3000/api/t', { headers }));
    expect(mocks.beginMutation).not.toHaveBeenCalled();
  });
});

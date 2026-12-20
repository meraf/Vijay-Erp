import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryError } from './lib/types';

const calls: string[] = [];
const mocks = vi.hoisted(() => ({
  userFromRequest: vi.fn(), beginMutation: vi.fn(), storeResponse: vi.fn(), releaseMutation: vi.fn(), rateLimit: vi.fn(),
  postStockMovement: vi.fn(), reverseMovement: vi.fn(), assertDispatchable: vi.fn(), afterDispatch: vi.fn(),
  stockOverview: vi.fn(), getCountSession: vi.fn(), approveCount: vi.fn(), assertAttachments: vi.fn(), countLineItems: vi.fn(),
  execute: vi.fn(),
}));
vi.mock('@/db/client', () => ({ db: {}, withTx: async (fn: (tx: unknown) => unknown) => fn({ execute: mocks.execute }) }));
vi.mock('@/config/env', () => ({ serverEnv: () => ({ PUBLIC_BASE_URL: 'http://localhost:3000' }) }));
vi.mock('@/modules/auth/server/request-user', () => ({ userFromRequest: mocks.userFromRequest }));
vi.mock('@/lib/api/idempotency', async (original) => ({ ...(await original<typeof import('@/lib/api/idempotency')>()), beginMutation: mocks.beginMutation, storeResponse: mocks.storeResponse, releaseMutation: mocks.releaseMutation }));
vi.mock('@/lib/api/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/api/rate-limit')>()), rateLimit: mocks.rateLimit }));
vi.mock('./server/ledger', () => ({ postStockMovement: mocks.postStockMovement, reverseMovement: mocks.reverseMovement }));
vi.mock('./server/dispatch-guard', () => ({ assertDispatchable: mocks.assertDispatchable, afterDispatch: mocks.afterDispatch }));
vi.mock('./server/counts', () => ({ approveCount: mocks.approveCount, getCountSession: mocks.getCountSession, cancelCount: vi.fn(), createCountSession: vi.fn(), recordCounts: vi.fn(), reopenCount: vi.fn(), startCount: vi.fn(), submitCount: vi.fn() }));
vi.mock('./server/queries', async (original) => ({ ...(await original<typeof import('./server/queries')>()), stockOverview: mocks.stockOverview, assertAttachments: mocks.assertAttachments, countLineItems: mocks.countLineItems }));

import { adjustRoute, countApproveRoute, countGetRoute, dispatchRoute, receiveRoute, reverseRoute, stockRoute } from './server/routes';
import { roleGrants, permissions } from './permissions';

const ORIGIN = 'http://localhost:3000';
const MID = '0192f2c4-7e3a-7b1c-8d4e-123456789abc';
const ITEM = '0192f2c4-7e3a-7b1c-8d4e-123456789abd';
const REASON = '0192f2c4-7e3a-7b1c-8d4e-123456789abe';
const user = (role: string) => ({ id: 'u1', username: 'ada', fullName: 'Ada', locale: 'en', roles: [role], permissions: new Set(roleGrants[role] ?? []), mustChangePassword: false });
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/inventory/x`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const get = (qs = '') => new Request(`${ORIGIN}/api/inventory/x${qs}`);
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const dispatchBody = { kind: 'dispatch', itemId: ITEM, quantity: '10.5', unit: 'kg' };

beforeEach(() => {
  vi.resetAllMocks();
  calls.length = 0;
  mocks.userFromRequest.mockResolvedValue(user('store_keeper'));
  mocks.rateLimit.mockResolvedValue({ allowed: true, count: 1, remaining: 9, retryAfterSeconds: 30 });
  mocks.beginMutation.mockResolvedValue({ kind: 'run' });
  mocks.execute.mockResolvedValue([]);
  mocks.assertAttachments.mockResolvedValue(undefined);
  mocks.assertDispatchable.mockImplementation(async () => { calls.push('guard'); });
  mocks.postStockMovement.mockImplementation(async () => { calls.push('post'); return { movements: [{ id: 'm1', kind: 'dispatch', batchId: null }], warnings: [], replayed: false }; });
  mocks.afterDispatch.mockImplementation(async () => { calls.push('after'); });
});

describe('inventory routes: access', () => {
  it('answers 401 without a session', async () => {
    mocks.userFromRequest.mockResolvedValue(null);
    expect((await stockRoute(get())).status).toBe(401);
  });
  it('lets a role with inventory.view read stock and passes parsed defaults to the query', async () => {
    mocks.userFromRequest.mockResolvedValue(user('auditor'));
    mocks.stockOverview.mockResolvedValue({ rows: [], total: 0, page: 1, pageSize: 25, byType: [], lowCount: 0, outCount: 0 });
    const res = await stockRoute(get('?level=low&pageSize=10'));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(mocks.stockOverview.mock.calls[0]![1]).toMatchObject({ level: 'low', page: 1, pageSize: 10, sort: 'code', dir: 'asc' });
  });
  it('refuses write routes to roles without the permission', async () => {
    mocks.userFromRequest.mockResolvedValue(user('production'));
    const res = await receiveRoute(post({ kind: 'receipt', itemId: ITEM, quantity: '1' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toEqual({ code: 'forbidden', params: { permission: 'inventory.receive' } });
    expect(mocks.postStockMovement).not.toHaveBeenCalled();
  });
  it('keeps count approval and reversal away from the store keeper', async () => {
    expect((await countApproveRoute(post({}), params(ITEM))).status).toBe(403);
    expect((await reverseRoute(post({ reason: 'typo' }), params(ITEM))).status).toBe(403);
    mocks.userFromRequest.mockResolvedValue(user('manager'));
    mocks.approveCount.mockResolvedValue({ movements: [], drift: [] });
    expect((await countApproveRoute(post({}), params(ITEM))).status).toBe(200);
  });
});

describe('inventory routes: movements', () => {
  it('receives stock with the mutation id and the session actor', async () => {
    mocks.postStockMovement.mockResolvedValue({ movements: [{ id: 'm1' }], warnings: [], replayed: false });
    const res = await receiveRoute(post({ kind: 'receipt', itemId: ITEM, quantity: '2.000' }, { 'x-client-mutation-id': MID }));
    expect(res.status).toBe(201);
    const input = mocks.postStockMovement.mock.calls[0]![1];
    expect(input).toMatchObject({ kind: 'receipt', clientMutationId: MID, actor: { userId: 'u1', label: 'Ada' } });
    expect(input.actor.can('inventory.receive')).toBe(true);
  });
  it('rejects a receipt body with another kind and over-precise quantities', async () => {
    expect((await receiveRoute(post({ kind: 'dispatch', itemId: ITEM, quantity: '1' }))).status).toBe(400);
    expect((await receiveRoute(post({ kind: 'receipt', itemId: ITEM, quantity: '1.2345' }))).status).toBe(400);
  });
  it('runs the dispatch guard before posting and the batch follow-up after, in that order', async () => {
    const res = await dispatchRoute(post(dispatchBody));
    expect(res.status).toBe(201);
    expect(calls).toEqual(['guard', 'post', 'after']);
  });
  it('does not post when the guard blocks the dispatch', async () => {
    mocks.assertDispatchable.mockRejectedValue(new InventoryError('dispatch_blocked', { violations: [] }, 409));
    const res = await dispatchRoute(post(dispatchBody));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('dispatch_blocked');
    expect(mocks.postStockMovement).not.toHaveBeenCalled();
    expect(mocks.afterDispatch).not.toHaveBeenCalled();
  });
  it('skips the guard and the follow-up when the same mutation was already posted', async () => {
    mocks.execute.mockResolvedValue([{ '?column?': 1 }]);
    mocks.postStockMovement.mockResolvedValue({ movements: [{ id: 'm1', kind: 'dispatch', batchId: null }], warnings: [], replayed: true });
    const res = await dispatchRoute(post(dispatchBody, { 'x-client-mutation-id': MID }));
    expect(res.status).toBe(201);
    expect(mocks.assertDispatchable).not.toHaveBeenCalled();
    expect(mocks.afterDispatch).not.toHaveBeenCalled();
  });
  it('requires a reason code and a note for adjustments', async () => {
    mocks.userFromRequest.mockResolvedValue(user('supervisor'));
    expect((await adjustRoute(post({ kind: 'adjustment_out', itemId: ITEM, quantity: '1' }))).status).toBe(400);
    const res = await adjustRoute(post({ kind: 'adjustment_out', itemId: ITEM, quantity: '1', reasonCodeId: REASON, notes: 'Rusted bundle' }));
    expect(res.status).toBe(201);
  });
  it('reverses a movement and re-syncs batch dispatch status', async () => {
    mocks.userFromRequest.mockResolvedValue(user('manager'));
    mocks.reverseMovement.mockResolvedValue({ id: 'r1', kind: 'reversal', batchId: 'b1' });
    const res = await reverseRoute(post({ reason: 'Wrong item' }), params(ITEM));
    expect(res.status).toBe(201);
    expect(mocks.reverseMovement.mock.calls[0]!.slice(1, 3)).toEqual([ITEM, 'Wrong item']);
    expect(mocks.afterDispatch).toHaveBeenCalledOnce();
  });
});

describe('inventory routes: blind counts', () => {
  const session = (status: string) => ({
    session: { id: 's1', number: 'CNT-1', status, blind: true },
    lines: [{ id: 'l1', itemId: ITEM, batchId: null, snapshotQty: '100.000', countedQty: null, variance: '5.000', note: null, movementId: null }],
  });
  beforeEach(() => mocks.countLineItems.mockResolvedValue(new Map()));
  it('hides expected quantities from counters while counting', async () => {
    mocks.getCountSession.mockResolvedValue(session('counting'));
    const body = (await (await countGetRoute(get(), params(ITEM))).json()).data;
    expect(body.blindHidden).toBe(true);
    expect(body.lines[0]).toMatchObject({ snapshotQty: null, variance: null });
  });
  it('shows them to approvers and after the count is submitted', async () => {
    mocks.getCountSession.mockResolvedValue(session('counting'));
    mocks.userFromRequest.mockResolvedValue(user('manager'));
    expect((await (await countGetRoute(get(), params(ITEM))).json()).data.lines[0].snapshotQty).toBe('100.000');
    mocks.userFromRequest.mockResolvedValue(user('store_keeper'));
    mocks.getCountSession.mockResolvedValue(session('review'));
    expect((await (await countGetRoute(get(), params(ITEM))).json()).data.lines[0].snapshotQty).toBe('100.000');
  });
  it('answers 404 for an unknown session', async () => {
    mocks.getCountSession.mockResolvedValue(null);
    expect((await countGetRoute(get(), params(ITEM))).status).toBe(404);
  });
});

describe('inventory role grants', () => {
  const ROLES = ['manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor'];
  const known = new Set(permissions.map((p) => p.key));
  it('covers the nine non-admin system roles (admin is implicit) with known permissions only', () => {
    for (const role of ROLES) {
      expect(roleGrants, role).toHaveProperty(role);
      for (const key of roleGrants[role]!) expect(known.has(key), `${role}:${key}`).toBe(true);
    }
  });
  it('gives the auditor read access only', () => expect(roleGrants.auditor).toEqual(['inventory.view']));
  it('keeps the gate, lab and HR roles away from stock writes', () => {
    for (const role of ['weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr']) {
      expect(roleGrants[role]!.filter((k) => k !== 'inventory.view'), role).toEqual([]);
    }
  });
  it('lets the store keeper receive, dispatch and count but not adjust, approve or reverse', () => {
    expect(roleGrants.store_keeper).toEqual(expect.arrayContaining(['inventory.receive', 'inventory.dispatch', 'inventory.count']));
    expect(roleGrants.store_keeper).not.toEqual(expect.arrayContaining(['inventory.adjust']));
    expect(roleGrants.store_keeper).not.toContain('inventory.count_approve');
    expect(roleGrants.store_keeper).not.toContain('inventory.reverse');
  });
});

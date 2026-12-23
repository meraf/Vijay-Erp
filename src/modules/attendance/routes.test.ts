import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ userFromRequest: vi.fn() }));
vi.mock('@/db/client', () => ({ db: {}, withTx: async (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock('@/config/env', () => ({ serverEnv: () => ({ PUBLIC_BASE_URL: 'http://localhost:3000' }) }));
vi.mock('@/modules/auth/server/request-user', () => ({ userFromRequest: session.userFromRequest }));
vi.mock('@/lib/api/rate-limit', async (original) => ({
  ...(await original<typeof import('@/lib/api/rate-limit')>()), rateLimit: async () => ({ allowed: true, count: 1, remaining: 9, retryAfterSeconds: 1 }),
}));
// The services are covered by attendance.db.test.ts; here only the HTTP layer is under test.
const stubs = vi.hoisted(() => async (original: () => Promise<unknown>) =>
  Object.fromEntries(Object.entries((await original()) as object).map(([name, value]) => [name, typeof value === 'function' && name !== 'AttendanceError' ? vi.fn(async () => []) : value])));
vi.mock('./server/index', stubs);
vi.mock('./server/lookups', stubs);

import { roleGrants } from './permissions';
import * as services from './server/index';
import * as r from './server/routes';

const ID = '0192f2c4-7e3a-7b1c-8d4e-123456789abc';
const as = (role: string) => session.userFromRequest.mockResolvedValue({
  id: ID, username: role, fullName: role, locale: 'en', roles: [role], permissions: new Set(roleGrants[role] ?? []), mustChangePassword: false,
});
const call = (route: (req: Request, ctx?: never) => Promise<Response>, method: string, body?: unknown, query = '') =>
  route(new Request(`http://localhost:3000/api/t${query}`, {
    method, headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve({ id: ID }) } as never);

/** [route, method, roles besides admin that may call it] */
const HR = ['hr'];
const VIEWERS = ['manager', 'supervisor', 'hr', 'auditor'];
const matrix: [keyof typeof r, string, string[]][] = [
  ['employeesListRoute', 'GET', ['manager', 'hr', 'auditor']], ['employeeGetRoute', 'GET', ['manager', 'hr', 'auditor']],
  ['employeeCreateRoute', 'POST', HR], ['employeeUpdateRoute', 'PUT', HR], ['assignShiftRoute', 'POST', HR],
  ['departmentSaveRoute', 'POST', HR], ['designationSaveRoute', 'POST', HR],
  ['lookupRoute', 'GET', VIEWERS], ['departmentsListRoute', 'GET', VIEWERS], ['designationsListRoute', 'GET', VIEWERS], ['shiftsListRoute', 'GET', VIEWERS],
  ['holidaysListRoute', 'GET', VIEWERS], ['reasonsListRoute', 'GET', VIEWERS], ['punchesListRoute', 'GET', VIEWERS],
  ['sheetsListRoute', 'GET', VIEWERS], ['sheetGetRoute', 'GET', VIEWERS], ['daysListRoute', 'GET', VIEWERS], ['verifiedDaysRoute', 'GET', VIEWERS],
  ['shiftSaveRoute', 'POST', HR], ['holidaySaveRoute', 'POST', HR], ['holidayDeleteRoute', 'DELETE', HR], ['reasonSaveRoute', 'POST', HR],
  ['manualPunchRoute', 'POST', ['manager', 'supervisor', 'hr']], ['correctPunchRoute', 'POST', ['manager', 'supervisor', 'hr']],
  ['assignUnmatchedRoute', 'POST', ['manager', 'supervisor', 'hr']], ['sheetCreateRoute', 'POST', ['manager', 'supervisor', 'hr']],
  ['sheetLinesRoute', 'PUT', ['manager', 'supervisor', 'hr']], ['sheetSubmitRoute', 'POST', ['manager', 'supervisor', 'hr']],
  ['decidePunchesRoute', 'POST', ['manager', 'supervisor', 'hr']], ['sheetDecideRoute', 'POST', ['manager', 'supervisor', 'hr']],
  ['recomputeRoute', 'POST', ['manager', 'supervisor', 'hr']],
  ['importPreviewRoute', 'POST', ['manager', 'hr']], ['importCommitRoute', 'POST', ['manager', 'hr']],
];
const ROLES = ['manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor'];

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('attendance API: access', () => {
  it('covers every exported route', () => {
    expect(matrix.map((m) => m[0]).sort()).toEqual(Object.keys(r).sort());
  });
  it.each(matrix)('%s (%s) lets in exactly its roles', async (name, method, allowed) => {
    const route = r[name] as never;
    for (const role of ['admin', ...ROLES]) {
      as(role);
      const res = await call(route, method, method === 'GET' || method === 'DELETE' ? undefined : {});
      expect(res.status !== 403, role).toBe(role === 'admin' || allowed.includes(role));
    }
    session.userFromRequest.mockResolvedValue(null);
    expect((await call(route, method, method === 'GET' || method === 'DELETE' ? undefined : {})).status).toBe(401);
  });
});

describe('attendance API: input', () => {
  beforeEach(() => as('hr'));

  it('reads paging and flags from the query string', async () => {
    expect((await call(r.punchesListRoute, 'GET', undefined, '?page=2&pageSize=10&unmatched=true&search=7')).status).toBe(200);
    expect(vi.mocked(services.listPunches).mock.calls[0]![1]).toEqual({ page: 2, pageSize: 10, unmatched: true, search: '7' });
    expect((await call(r.punchesListRoute, 'GET', undefined, '?pageSize=5000')).status).toBe(400);
  });
  it('asks for verified days by employee list', async () => {
    await call(r.verifiedDaysRoute, 'GET', undefined, `?employeeIds=${ID},${ID}&from=2026-03-01&to=2026-03-31`);
    expect(vi.mocked(services.getVerifiedAttendance).mock.calls[0]!.slice(1)).toEqual([[ID, ID], '2026-03-01', '2026-03-31']);
    expect((await call(r.verifiedDaysRoute, 'GET', undefined, '?from=2026-03-01&to=2026-03-31')).status).toBe(400);
  });
  it('takes the sheet id from the path, not the body', async () => {
    const res = await call(r.sheetDecideRoute, 'POST', { decision: 'approve', sheetId: '0192f2c4-7e3a-7b1c-8d4e-000000000000' });
    expect(res.status).toBe(200);
    expect(vi.mocked(services.decideSheet).mock.calls[0]![1]).toEqual({ decision: 'approve', sheetId: ID });
  });
  it('limits a recompute to 62 days', async () => {
    const res = await call(r.recomputeRoute, 'POST', { from: '2026-01-01', to: '2026-03-04' });
    expect(await res.json()).toEqual({ ok: false, error: { code: 'invalid_range', params: { max: 62 } } });
    expect(services.recomputeRange).not.toHaveBeenCalled();
  });
  it('rejects an upload without a file, and a bad PIN map', async () => {
    expect((await (await call(r.importPreviewRoute, 'POST', {})).json()).error.code).toBe('invalid_upload');
    const form = new FormData();
    form.set('file', new File(['pin,datetime'], 'p.csv'));
    form.set('pinMap', '{"7":"nobody"}');
    const res = await r.importPreviewRoute(new Request('http://localhost:3000/api/t', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: form }));
    expect((await res.json()).error).toEqual({ code: 'invalid_input', params: { field: 'pinMap' } });
  });
});

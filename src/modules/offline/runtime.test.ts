import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';

it('keeps a mutation while the server is down and delivers it when the connection returns', async () => {
  let up = false;
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('reportError', (error: unknown) => { throw error; });
  vi.stubGlobal('fetch', async () => {
    if (!up) throw new TypeError('failed');
    return Response.json({ ok: true });
  });
  const { enqueueMutation, offlineRuntime } = await import('./client');
  const { connectivity, view } = offlineRuntime();

  expect((await enqueueMutation({ route: '/api/a', method: 'POST', body: {}, label: 'a' })).status).toBe('queued');
  await vi.waitFor(() => expect(view.get()?.summary.pending).toBe(1));
  await vi.waitFor(() => expect(connectivity.get().status).toBe('server_unreachable'));
  up = true;
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(view.get()?.summary.unsent).toBe(0));
  expect(connectivity.get().status).toBe('online');
});

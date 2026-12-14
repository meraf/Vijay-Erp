import { createConnectivity, probeHealth } from './connectivity';
import { createOutbox } from './outbox';
import { createRefData } from './refdata';
import { createFetchTransport } from './transport';
import type { BlobSummary, OutboxEvent, OutboxItem, OutboxSummary } from './types';

export interface OutboxView {
  records: OutboxItem[];
  blobs: BlobSummary[];
  summary: OutboxSummary;
  /** Upload fraction (0 to 1) by blob id. */
  progress: Record<string, number>;
}

function createRuntime() {
  const connectivity = createConnectivity({ probe: () => probeHealth() });
  const listeners = new Set<(event: OutboxEvent) => void>();
  const emit = (event: OutboxEvent) => listeners.forEach((listener) => listener(event));
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('rebar-offline');
  if (channel) channel.onmessage = (message: MessageEvent<OutboxEvent>) => emit(message.data);

  const outbox = createOutbox({
    transport: createFetchTransport({ onReachable: connectivity.reportSuccess, onUnreachable: () => void connectivity.check() }),
    onEvent(event) {
      emit(event);
      if (event.type !== 'progress') channel?.postMessage(event);
    },
  });
  const refData = createRefData({ open: outbox.open, fetch: (...args) => fetch(...args) });

  // One shared snapshot of the queue, so many badges do not each read IndexedDB.
  let view: OutboxView | null = null;
  let loading = false;
  let stale = false;
  const viewListeners = new Set<() => void>();
  const publish = (next: OutboxView) => {
    view = next;
    viewListeners.forEach((listener) => listener());
  };
  /** Changes that arrive during a read are folded into one more read. */
  async function reload() {
    stale = true;
    if (loading) return;
    loading = true;
    try {
      while (stale) {
        stale = false;
        const lists = await outbox.list();
        publish({ ...lists, summary: await outbox.summary(lists), progress: view?.progress ?? {} });
      }
    } finally {
      loading = false;
    }
  }
  listeners.add((event) => {
    if (event.type !== 'progress') void reload().catch(reportError);
    else if (view) publish({ ...view, progress: { ...view.progress, [event.id]: event.total ? event.loaded / event.total : 0 } });
  });

  const flush = () => void outbox.flush().catch(reportError);
  const sendWaiting = () => void outbox.retryPending().catch(reportError);
  let previous = connectivity.get().status;
  connectivity.subscribe(() => {
    const { status } = connectivity.get();
    if (status === 'online' && previous !== 'online') sendWaiting();
    previous = status;
  });
  window.addEventListener('online', () => {
    void connectivity.check();
    sendWaiting();
  });
  window.addEventListener('offline', () => void connectivity.check());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void connectivity.check();
    flush();
  });
  // The timer delivers items whose backoff has elapsed.
  setInterval(flush, 5000);
  let ticks = 0;
  setInterval(() => {
    if (++ticks % 4 === 0 || connectivity.get().status !== 'online') void connectivity.check();
  }, 15_000);

  // Ask the browser not to evict unsent work when the disk fills up.
  void navigator.storage?.persist?.();
  void connectivity.check();
  void reload().catch(reportError);
  sendWaiting(); // Opening the app is a good moment to skip old backoff waits.

  return {
    outbox,
    refData,
    connectivity,
    subscribe(listener: (event: OutboxEvent) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    view: {
      get: () => view,
      subscribe(listener: () => void) {
        viewListeners.add(listener);
        return () => { viewListeners.delete(listener); };
      },
    },
    /** Drops downloaded data only. Unsent records and files are kept. */
    async clearCache() {
      await (await outbox.open()).delete('refdata', 'snapshot');
      if (typeof caches !== 'undefined') await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
    },
    async storageUsage() {
      const estimate = await navigator.storage?.estimate?.();
      return estimate ? { used: estimate.usage ?? 0, total: estimate.quota ?? 0 } : null;
    },
  };
}

let instance: ReturnType<typeof createRuntime> | undefined;
export function offlineRuntime() {
  if (typeof window === 'undefined') throw new Error('offline_runtime_on_server');
  return (instance ??= createRuntime());
}

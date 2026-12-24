/** Next.js startup hook. A self-hosted plant server runs the sync worker in process. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.BUILD_TARGET === 'server') {
    const { startSyncWorker } = await import('@/modules/sync/worker');
    startSyncWorker();
  }
}

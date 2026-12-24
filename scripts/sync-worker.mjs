// Standalone plant sync worker: `npm run sync:worker`. Safe beside the in-process one (advisory lock).
import { closeDb } from '../src/db/client.ts';
import { startSyncWorker } from '../src/modules/sync/worker.ts';

try {
  process.loadEnvFile('.env');
} catch {
  /* no .env file */
}
const stop = startSyncWorker();
if (!stop) {
  console.error('sync worker needs SYNC_ENABLED=true and APP_ROLE=site');
  process.exit(1);
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => void stop().then(closeDb).finally(() => process.exit(0)));
}

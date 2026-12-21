import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { serverEnv } from '@/config/env';

function connect() {
  const env = serverEnv();
  if (!env.DATABASE_URL) throw new Error('database_url_missing');
  // Short connect timeout (a sleeping Neon database wakes in about a second), connections recycled before the pooler drops them.
  const sql = postgres(env.DATABASE_URL, { max: env.DATABASE_POOL_MAX, prepare: env.DATABASE_PREPARE, idle_timeout: 20, max_lifetime: 60 * 30, connect_timeout: 15, connection: { application_name: 'vijay-erp' } });
  process.once('SIGTERM', () => void closeDb().finally(() => {
    if (process.listenerCount('SIGTERM') === 0) process.kill(process.pid, 'SIGTERM');
  }));
  return { sql, orm: drizzle(sql) };
}
type Connection = ReturnType<typeof connect>;
const store = globalThis as typeof globalThis & { rebarDb?: Connection };
const connection = () => (store.rebarDb ??= connect());

/** Connects on first use, so builds work without DATABASE_URL. */
export const db = new Proxy({} as Connection['orm'], {
  get(_, prop) {
    const orm = connection().orm;
    const value = Reflect.get(orm, prop);
    return typeof value === 'function' ? value.bind(orm) : value;
  },
});
export type Tx = Parameters<Parameters<Connection['orm']['transaction']>[0]>[0];
export const withTx = <T>(fn: (tx: Tx) => Promise<T>) => connection().orm.transaction(fn);

export async function closeDb() {
  const current = store.rebarDb;
  store.rebarDb = undefined;
  await current?.sql.end({ timeout: 5 });
}

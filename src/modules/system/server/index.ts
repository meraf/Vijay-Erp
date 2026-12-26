import { readdir, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { getStorage } from '@/adapters/storage';
import { serverEnv } from '@/config/env';
import { db } from '@/db/client';
import { overview } from '@/modules/backup/server';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { signerState } from '@/modules/quality/server/keys';
import { above, backupLevel, type Check } from '../lib/health';

const tx = () => db as unknown as Executor;

async function guard(id: Check['id'], run: () => Promise<Omit<Check, 'id'>>): Promise<Check> {
  try {
    return { id, ...(await run()) };
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', check: id, message: error instanceof Error ? error.message : String(error) }));
    return { id, level: 'bad', code: 'failed' };
  }
}

export async function migrationState(): Promise<Omit<Check, 'id'>> {
  const applied = new Set((await rows<{ name: string }>(tx(), sql`SELECT name FROM _migrations`)).map((r) => r.name));
  const files = await readdir(join(process.cwd(), 'db', 'migrations')).catch(() => null);
  if (!files) return { level: 'off', code: 'migrationsUnknown', value: applied.size };
  const pending = files.filter((f) => f.endsWith('.sql') && !applied.has(f)).length;
  return pending ? { level: 'bad', code: 'pending', value: pending } : { level: 'ok', code: 'applied', value: applied.size };
}

export async function systemChecks(now = new Date()): Promise<Check[]> {
  const env = serverEnv();
  const server = env.BUILD_TARGET === 'server';
  return Promise.all([
    guard('database', async () => {
      const start = Date.now();
      await rows(tx(), sql`SELECT 1`);
      const ms = Date.now() - start;
      return { level: above(ms, 300, 2000), code: 'latency', value: ms };
    }),
    guard('migrations', migrationState),
    guard('storage', async () => {
      const storage = getStorage();
      const key = `health/probe-${Date.now()}.txt`;
      await storage.put({ key, body: new TextEncoder().encode('ok'), contentType: 'text/plain' });
      const read = new TextDecoder().decode(await storage.get(key));
      await storage.delete(key);
      return read === 'ok' ? { level: 'ok', code: 'readWrite' } : { level: 'bad', code: 'failed' };
    }),
    guard('clock', async () => {
      const [row] = await rows<{ ms: string }>(tx(), sql`SELECT (extract(epoch FROM clock_timestamp()) * 1000)::text AS ms`);
      const seconds = Math.round(Math.abs(Date.now() - Number(row!.ms)) / 1000);
      return { level: above(seconds, 5, 60), code: 'drift', value: seconds };
    }),
    guard('signing', async () => {
      const code = await signerState(tx(), env);
      return { level: code === 'present' || code === 'stored' || code === 'onFirstUse' ? 'ok' : 'bad', code };
    }),
    guard('backup', async () => {
      if (!server) return { level: 'off', code: 'hosted' };
      const info = await overview(tx());
      if (info.mode !== 'server') return { level: 'off', code: 'hosted' };
      const good = info.items.map((i) => i.createdAt).sort().at(-1) ?? null;
      return backupLevel(good, info.lastRun?.ok === false, now);
    }),
    guard('disk', async () => {
      if (!server) return { level: 'off', code: 'hosted' };
      const s = await statfs(process.cwd());
      const used = Math.round((1 - s.bavail / s.blocks) * 100);
      return { level: above(used, 80, 92), code: 'diskUsed', value: used };
    }),
    guard('maintenance', async () => {
      const on = (await overview(tx())).maintenance;
      return on ? { level: 'warn', code: 'on' } : { level: 'ok', code: 'offState' };
    }),
  ]);
}

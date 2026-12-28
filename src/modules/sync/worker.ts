import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import postgres from 'postgres';
import { getStorage } from '@/adapters/storage';
import type { Storage } from '@/adapters/storage/types';
import { serverEnv } from '@/config/env';
import { withTx } from '@/db/client';
import { NEVER_SYNCED, PAYROLL, classify } from './config';
import { CHUNK_BYTES, MAX_FILE_BYTES, chunkCount, chunkOf, chunkSignText, statusSignText, throttleMs, type BlobSource } from './blob';
import { sealBatch, verifyBatch, type Batch, type Change } from './protocol';
import { applyBatch } from './server/apply';
import { blobFiles } from './server/blob';
import { MAX_BODY, signPull } from './server/endpoint';
import { readOptions, type SyncOptions } from './server/options';

/** Plant-side sync worker. Head office only serves the route handlers. */
export interface SyncContext {
  run: typeof withTx;
  fetch: typeof fetch;
  peerUrl: string;
  siteId: string;
  token: string;
  allowPayroll: boolean;
  storage?: Storage;
}

const LEADER_LOCK = 727276;
const POLL_MS = 2_000;
const MAX_PAGES = 20;
/** File copies stop after this long in one cycle, so records are not held back by a large backlog. */
const BLOB_BUDGET_MS = 60_000;

export class SyncError extends Error {
  constructor(public code: string, public params: Record<string, string> = {}) {
    super(code);
  }
}

export const backoffMs = (failures: number, random = Math.random()) =>
  Math.round(Math.min(300_000, 5_000 * 2 ** Math.min(failures, 10)) * (0.5 + random / 2));

/** Longest prefix that fits one serverless request body. */
export function fitBody(rows: Change[], max = MAX_BODY - 10_000): Change[] {
  let size = 0;
  return rows.filter((r) => (size += Buffer.byteLength(JSON.stringify(r))) < max);
}

/** Parents before children; cycles and self references are ignored. */
export function dependencyOrder(tables: string[], edges: { child: string; parent: string }[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (table: string) => {
    if (seen.has(table)) return;
    seen.add(table);
    for (const e of edges) if (e.child === table && tables.includes(e.parent)) visit(e.parent);
    out.push(table);
  };
  tables.forEach(visit);
  return out;
}

const list = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);
const seqList = (rows: Change[]) => sql.join(rows.map((r) => sql`${r.seq}::bigint`), sql`, `);

async function schemaOf(ctx: SyncContext) {
  const found = await ctx.run((tx) => tx.execute(sql`select name from _migrations order by name desc limit 1`));
  return String(found[0]?.name ?? '');
}

async function call(ctx: SyncContext, path: string, init: RequestInit, timeoutMs = 30_000): Promise<unknown> {
  let body: { ok: boolean; data?: unknown; error?: { code: string; params?: Record<string, string> } };
  try {
    const response = await ctx.fetch(new URL(path, ctx.peerUrl), { ...init, signal: AbortSignal.timeout(timeoutMs) });
    body = await response.json();
  } catch {
    throw new SyncError('unreachable');
  }
  if (!body.ok) throw new SyncError(body.error?.code.replace('sync.errors.', '') ?? 'unreachable', body.error?.params);
  return body.data;
}

/** Sends the next ordered batch. An unconfirmed batch is resent unchanged, so head office sees a duplicate. */
export async function pushOnce(ctx: SyncContext, batchSize = 500): Promise<number> {
  const excluded = [...NEVER_SYNCED, ...(ctx.allowPayroll ? [] : PAYROLL)];
  const found = await ctx.run(async (tx) => {
    // Waits for in-flight writers so that batches keep commit order.
    await tx.execute(sql`lock table sync_outbox in share mode`);
    // A batch already marked is resent whole, even if the batch size setting has since been lowered.
    const select = (which: SQL, limit: number) => tx.execute(sql`select seq::text as seq, table_name, row_id, op, row from sync_outbox
      where acked_at is null and ${which} and table_name not in (${list(excluded)}) order by seq limit ${limit}`);
    const inFlight = await select(sql`batch_id is not null`, 500);
    return inFlight.length ? inFlight : select(sql`batch_id is null`, batchSize);
  });
  if (!found.length) return 0;
  const page = fitBody(found.map((r) => ({
    seq: String(r.seq), table: String(r.table_name), rowId: String(r.row_id),
    op: r.op as Change['op'], row: r.row as Record<string, unknown>,
  })));
  if (!page.length) throw new SyncError('too_large');
  const batch = sealBatch(ctx.siteId, await schemaOf(ctx), page, ctx.token);
  await ctx.run((tx) => tx.execute(sql`update sync_outbox set batch_id = ${batch.batchId} where seq in (${seqList(page)})`));
  await call(ctx, '/api/sync/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch) });
  await ctx.run((tx) => tx.execute(sql`update sync_outbox set acked_at = now() where seq in (${seqList(page)}) and acked_at is null`));
  return page.length;
}

/** Pulls one page of head-office changes. The cursor moves only after the page is applied. */
export async function pullOnce(ctx: SyncContext): Promise<number> {
  const state = await ctx.run((tx) => tx.execute(sql`select last_acked_seq::text as cursor from sync_state where peer = 'hq'`));
  const since = String(state[0]?.cursor ?? '0');
  const schema = await schemaOf(ctx);
  const at = String(Date.now());
  const data = (await call(ctx, `/api/sync/pull?since=${since}`, {
    headers: {
      'x-sync-site': ctx.siteId, 'x-sync-time': at, 'x-sync-schema': schema,
      'x-sync-signature': signPull(ctx.token, ctx.siteId, at, since, schema),
    },
  })) as { batch: Batch | null };
  const batch = data.batch;
  if (!batch) return 0;
  if (!verifyBatch(batch, ctx.token)) throw new SyncError('bad_signature');
  if (batch.schemaVersion !== schema) throw new SyncError('schema_mismatch', { local: schema, remote: batch.schemaVersion });
  const foreign = batch.rows.find((r) => classify(r.table) !== 'hq');
  if (foreign) throw new SyncError('table_refused', { table: foreign.table });
  await applyBatch(batch, 'hq', ctx.run);
  await ctx.run((tx) => tx.execute(sql`insert into sync_state (peer, last_acked_seq) values ('hq', ${batch.toSeq}::bigint)
    on conflict (peer) do update set last_acked_seq = excluded.last_acked_seq`));
  return batch.rows.length;
}

const signed = (ctx: SyncContext, what: string, hash: string): Record<string, string> => {
  const at = String(Date.now());
  return { 'x-sync-site': ctx.siteId, 'x-sync-time': at, 'x-sync-signature': signPull(ctx.token, ctx.siteId, at, what, hash) };
};
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sends one file, in parts when it is large, skipping the parts head office already holds. */
async function sendFile(ctx: SyncContext, source: BlobSource, id: string, body: Uint8Array, kbps: number) {
  const count = chunkCount(body.byteLength);
  const path = `/api/sync/blob?source=${source}&id=${id}&parts=${count}`;
  let have: number[] = [];
  if (count > 1) {
    const found = (await call(ctx, path, { headers: signed(ctx, statusSignText(source, id, count), '') })) as { stored: boolean; have: number[] };
    if (found.stored) return;
    // With every part present but no file, one part is sent again so that head office assembles it.
    have = found.have.length === count ? found.have.slice(1) : found.have;
  }
  let stored = false;
  for (let index = 0; index < count && !stored; index++) {
    if (have.includes(index)) continue;
    const part = new Uint8Array(chunkOf(body, index));
    const started = Date.now();
    const hash = createHash('sha256').update(part).digest('hex');
    const answer = (await call(ctx, `${path}&part=${index}`, {
      method: 'PUT', body: part,
      headers: { 'content-type': 'application/octet-stream', ...signed(ctx, chunkSignText(source, id, index, count), hash) },
    }, 120_000)) as { stored: boolean };
    stored = answer.stored;
    const wait = throttleMs(part.byteLength, kbps, Date.now() - started);
    if (wait) await sleep(wait);
  }
  if (!stored) throw new SyncError('incomplete');
}

/** Copies gate photos, issued PDFs and uploads whose records head office already has. Each is tracked, so a restart carries on. */
export async function pushBlobs(ctx: SyncContext, options?: SyncOptions): Promise<number> {
  const { storage } = ctx;
  if (!storage) return 0;
  const { bandwidth_kbps: kbps, max_attempts: max } = options ?? (await ctx.run((tx) => readOptions(tx)));
  const due = await ctx.run((tx) => tx.execute(sql`select q.source, f.id::text as id, f.key, f.sha256, f.size::text as size
    from sync_blob_queue q join ${blobFiles()} f on f.source = q.source and f.id = q.file_id
    where q.done_at is null and q.next_attempt_at <= now() and q.attempts < ${max}
    and not exists (select 1 from sync_outbox o where o.acked_at is null and o.table_name = q.source and o.row_id = f.id::text)
    order by q.attempts, f.created_at limit 20`));
  const deadline = Date.now() + BLOB_BUDGET_MS;
  let sent = 0;
  for (const file of due) {
    if (Date.now() > deadline) break;
    const id = String(file.id);
    const source = String(file.source) as BlobSource;
    const mine = sql`source = ${source} and file_id = ${id}::uuid`;
    try {
      if (Number(file.size) > MAX_FILE_BYTES) throw new SyncError('too_large');
      const body = new Uint8Array(await storage.get(String(file.key)));
      if (createHash('sha256').update(body).digest('hex') !== file.sha256) throw new SyncError('hash_mismatch');
      await sendFile(ctx, source, id, body, kbps);
      await ctx.run((tx) => tx.execute(sql`update sync_blob_queue set done_at = now(), last_error = null where ${mine}`));
      sent++;
    } catch (error) {
      const reason = error instanceof SyncError ? error.code : 'read_failed';
      // An unreachable head office says nothing about the file, so it does not use up one of its attempts.
      if (reason === 'unreachable') break;
      await ctx.run((tx) => tx.execute(sql`update sync_blob_queue set attempts = attempts + 1, last_error = ${reason},
        next_attempt_at = now() + make_interval(secs => least(3600, 30 * power(2, least(attempts, 7)))) where ${mine}`));
    }
  }
  return sent;
}

/** "Sync now": the waiting loop sees the request, and files that had given up are tried again. */
export function requestSync(run: typeof withTx) {
  return run(async (tx) => {
    await tx.execute(sql`insert into sync_state (peer, requested_at) values ('hq', now())
      on conflict (peer) do update set requested_at = now()`);
    await tx.execute(sql`update sync_blob_queue set attempts = 0, next_attempt_at = now() where done_at is null`);
  });
}

/**
 * Queues every existing row once, parents first. Pending changes of the same tables are replaced, because the
 * snapshot already holds their result. To run it again, delete the sync_state row with peer = 'backfill'.
 */
export function backfill(ctx: SyncContext): Promise<number> {
  return ctx.run(async (tx) => {
    const fresh = await tx.execute(sql`insert into sync_state (peer) values ('backfill') on conflict do nothing returning peer`);
    if (!fresh.length) return 0;
    // The capture trigger's arguments hold the key columns and the redacted columns.
    const triggers = await tx.execute(sql`select c.relname as name, encode(t.tgargs, 'escape') as args
      from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_sync_capture' and pg_table_is_visible(c.oid)`);
    const meta = new Map<string, { pk: string[]; redacted: string }>();
    for (const t of triggers) {
      const name = String(t.name);
      const kind = classify(name);
      if (!kind || kind === 'never' || (kind === 'payroll' && !ctx.allowPayroll)) continue;
      const [pk = '', redacted = ''] = String(t.args).split('\\000');
      meta.set(name, { pk: pk.split(','), redacted });
    }
    const tables = [...meta.keys()];
    if (!tables.length) return 0;
    const links = await tx.execute(sql`select c.relname as child, p.relname as parent,
        case when array_length(f.conkey, 1) = 1 then a.attname end as col
      from pg_constraint f join pg_class c on c.oid = f.conrelid join pg_class p on p.oid = f.confrelid
      join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
      where f.contype = 'f' and pg_table_is_visible(c.oid) order by f.conname desc`);
    const edges = links.map((l) => ({ child: String(l.child), parent: String(l.parent), col: l.col ? String(l.col) : null }));

    await tx.execute(sql`lock table ${sql.join(tables.map((t) => sql.identifier(t)), sql`, `)} in share mode`);
    await tx.execute(sql`delete from sync_outbox where acked_at is null and table_name in (${list(tables)})`);
    let total = 0;
    for (const name of dependencyOrder(tables, edges)) {
      const { pk, redacted } = meta.get(name)!;
      const table = sql.identifier(name);
      const rowId = sql.join(pk.map((c) => sql`x.${sql.identifier(c)}::text`), sql`, `);
      const order = sql.join(pk.map((c) => sql`x.${sql.identifier(c)}`), sql`, `);
      const self = edges.find((e) => e.child === name && e.parent === name && e.col && e.col !== 'id');
      // A supervisor can be newer than the person supervised, so self-referencing tables go by depth.
      const tree = self?.col
        ? sql`with recursive tree as (select id, 0 as depth from ${table} where ${sql.identifier(self.col)} is null
            union all select c.id, tree.depth + 1 from ${table} c join tree on c.${sql.identifier(self.col)} = tree.id) `
        : sql``;
      const queued = await tx.execute(sql`${tree}insert into sync_outbox (table_name, row_id, op, row)
        select ${name}, concat_ws('|', ${rowId}), 'upsert', to_jsonb(x) - string_to_array(${redacted}, ',')
        from ${table} x ${self ? sql`left join tree on tree.id = x.id order by tree.depth, ${order}` : sql`order by ${order}`}
        returning 1`);
      total += queued.length;
    }
    return total;
  });
}

export function setPaused(run: typeof withTx, paused: boolean) {
  return run((tx) => tx.execute(sql`insert into sync_state (peer, paused) values ('hq', ${paused})
    on conflict (peer) do update set paused = excluded.paused`));
}

/** One full round: head-office changes first, then local ones. */
export async function runCycle(ctx: SyncContext): Promise<'paused' | 'synced'> {
  const state = await ctx.run((tx) => tx.execute(sql`select paused from sync_state where peer = 'hq'`));
  if (state[0]?.paused) return 'paused';
  for (let i = 0; i < MAX_PAGES && (await pullOnce(ctx)) > 0; i++);
  await backfill(ctx);
  const options = await ctx.run((tx) => readOptions(tx));
  for (let i = 0; i < MAX_PAGES && (await pushOnce(ctx, options.batch_size)) > 0; i++);
  await pushBlobs(ctx, options);
  const schema = await schemaOf(ctx);
  await ctx.run((tx) => tx.execute(sql`insert into sync_state (peer, last_success_at, schema_version) values ('hq', now(), ${schema})
    on conflict (peer) do update set last_success_at = now(), last_error = null, schema_version = excluded.schema_version`));
  return 'synced';
}

export function recordError(ctx: SyncContext, error: unknown) {
  const known = error instanceof SyncError ? error : new SyncError('apply_failed');
  const text = JSON.stringify({ code: `sync.errors.${known.code}`, params: known.params });
  return ctx.run((tx) => tx.execute(sql`insert into sync_state (peer, last_error) values ('hq', ${text})
    on conflict (peer) do update set last_error = excluded.last_error`));
}

/** Starts the loop when this process is a configured plant server. Returns a stop function, or null. */
export function startSyncWorker(): (() => Promise<void>) | null {
  const env = serverEnv();
  const { SYNC_PEER_URL: peerUrl, SYNC_SITE_ID: siteId, SYNC_SITE_TOKEN: token, DATABASE_URL: url } = env;
  if (!env.SYNC_ENABLED || env.APP_ROLE !== 'site') return null;
  if (!peerUrl || !siteId || !token || !url) {
    console.error('sync worker not started: set SYNC_PEER_URL, SYNC_SITE_ID, SYNC_SITE_TOKEN and DATABASE_URL');
    return null;
  }
  const ctx: SyncContext = { run: withTx, fetch, peerUrl, siteId, token, allowPayroll: env.SYNC_ALLOW_PAYROLL, storage: getStorage() };
  // A session lock needs its own connection that is never recycled.
  const lock = postgres(url, { max: 1, idle_timeout: 0, max_lifetime: null, prepare: false });
  const isLeader = async () => {
    const [row] = await lock`select case when exists (select 1 from pg_locks where locktype = 'advisory'
      and classid = 0 and objid = ${LEADER_LOCK} and pid = pg_backend_pid()) then true
      else pg_try_advisory_lock(${LEADER_LOCK}) end as held`;
    return row?.held === true;
  };
  let stopped = false;
  let wake = () => {};
  const requested = async () => String((await ctx.run((tx) => tx.execute(sql`select requested_at::text as at from sync_state where peer = 'hq'`)))[0]?.at ?? '');
  // Waits for the interval, but returns early on shutdown or when someone presses "Sync now".
  const pause = async (ms: number, seen: string) => {
    for (const end = Date.now() + ms; !stopped && Date.now() < end;) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(POLL_MS, end - Date.now()));
        wake = () => { clearTimeout(timer); resolve(); };
      });
      if (!stopped && (await requested().catch(() => seen)) !== seen) return;
    }
  };
  const loop = (async () => {
    let failures = 0;
    while (!stopped) {
      const seen = await requested().catch(() => '');
      let wait: number;
      try {
        if (await isLeader()) await runCycle(ctx);
        failures = 0;
        wait = (await ctx.run((tx) => readOptions(tx))).interval_seconds * 1000;
      } catch (error) {
        wait = backoffMs(failures++);
        console.error('sync cycle failed', error);
        await recordError(ctx, error).catch(() => {});
      }
      if (!stopped) await pause(wait, seen);
    }
  })();
  return async () => {
    stopped = true;
    wake();
    await loop;
    await lock.end({ timeout: 5 });
  };
}

import { sql } from 'drizzle-orm';
import { withTx } from '@/db/client';
import { HQ_OWNED } from '@/modules/sync/config';
import { sealBatch, type Change } from '@/modules/sync/protocol';
import { MAX_BODY, fail, ok, samePullSignature, schemaVersion, signPull, token } from '@/modules/sync/server/endpoint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Headers: x-sync-site, x-sync-time (ms), x-sync-schema, x-sync-signature (see signPull). */
export async function GET(request: Request) {
  const secret = token();
  if (!secret) return fail('not_configured', 503);
  const header = (name: string) => request.headers.get(`x-sync-${name}`) ?? '';
  const since = new URL(request.url).searchParams.get('since') ?? '0';
  const site = header('site'), at = header('time'), remote = header('schema');
  if (!/^\d{1,18}$/.test(since) || !site) return fail('invalid_batch', 400);
  if (!samePullSignature(signPull(secret, site, at, since, remote), header('signature'))) return fail('bad_signature', 401);
  if (!(Math.abs(Date.now() - Number(at)) <= 300_000)) return fail('expired', 401);
  const local = await schemaVersion();
  if (remote !== local) return fail('schema_mismatch', 409, { local, remote });

  const found = await withTx(async (tx) => {
    // Waits for in-flight writers, so no lower seq can commit after the cursor has passed it.
    await tx.execute(sql`lock table sync_outbox in share mode`);
    return tx.execute(sql`select seq::text as seq, table_name, row_id, op, row from sync_outbox
      where seq > ${since}::bigint and table_name in (${sql.join(HQ_OWNED.map((t) => sql`${t}`), sql`, `)})
      order by seq limit 500`);
  });
  const changes: Change[] = found.map((r) => ({
    seq: String(r.seq), table: String(r.table_name), rowId: String(r.row_id),
    op: r.op as Change['op'], row: r.row as Record<string, unknown>,
  }));
  // Stay under the serverless body limit.
  let size = 0;
  const page = changes.filter((c) => (size += Buffer.byteLength(JSON.stringify(c))) < MAX_BODY - 10_000);
  return ok({ batch: page.length ? sealBatch('hq', local, page, secret) : null });
}

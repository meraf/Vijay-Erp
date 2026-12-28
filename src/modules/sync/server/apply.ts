import { sql } from 'drizzle-orm';
import { withTx, type Tx } from '@/db/client';
import { classify } from '../config';
import type { Batch, Change } from '../protocol';

/** Applies a verified batch in one transaction. `from` is the side that sent it. */
export function applyBatch(batch: Batch, from: 'site' | 'hq', run: typeof withTx = withTx) {
  return run(async (tx) => {
    await tx.execute(sql`select set_config('sync.applying', 'on', true)`);
    const fresh = await tx.execute(sql`insert into sync_inbox_applied (batch_id, origin_site_id, checksum)
      values (${batch.batchId}, ${batch.siteId}, ${batch.checksum}) on conflict do nothing returning batch_id`);
    if (fresh.length === 0) return { ackedSeq: batch.toSeq, duplicate: true };
    for (const change of batch.rows) await applyRow(tx, change, from);
    return { ackedSeq: batch.toSeq, duplicate: false };
  });
}

async function applyRow(tx: Tx, c: Change, from: 'site' | 'hq') {
  const kind = classify(c.table);
  if (!kind || kind === 'never') throw new Error('sync_table_refused');
  // A signing key from the other side is only for checking signatures: added inactive, never changed here.
  const isKey = c.table === 'signing_keys';
  if (isKey && c.op === 'delete') return;
  if (isKey) c = { ...c, row: { ...c.row, active: false } };
  const table = sql.identifier(c.table);
  const incoming = sql`jsonb_populate_record(null::${table}, ${JSON.stringify(c.row)}::text::jsonb)`;
  const keys = await tx.execute(sql`select a.attname as name from pg_index i join pg_attribute a
    on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = to_regclass(${c.table}) and i.indisprimary`);
  const pkNames = keys.map((k) => String(k.name));
  const names = (list: string[]) => sql.join(list.map((n) => sql.identifier(n)), sql`, `);
  const pk = names(pkNames);
  const siteToHq = from === 'site' && kind === 'hq' && !isKey;

  if (from === 'hq' && kind === 'hq' && !isKey) {
    const edited = await tx.execute(sql`update sync_outbox set acked_at = now()
      where table_name = ${c.table} and row_id = ${c.rowId} and acked_at is null returning seq, row, op`);
    const local = Array.from(edited).sort((a, b) => Number(a.seq) - Number(b.seq)).at(-1);
    if (local) await tx.execute(sql`insert into sync_conflicts (table_name, row_id, op, local, remote, resolution)
      values (${c.table}, ${c.rowId}, ${String(local.op)}, ${JSON.stringify(local.row)}::text::jsonb, ${JSON.stringify(c.row)}::text::jsonb, 'head_office')`);
  }
  if (siteToHq) {
    // Head office wins: keep its copy and record what the site wanted.
    const json = JSON.stringify(c.row);
    const differs = c.op === 'delete' ? sql`true` : sql`not (to_jsonb(t) @> (${json}::text::jsonb - 'updated_at'))`;
    await tx.execute(sql`insert into sync_conflicts (table_name, row_id, op, local, remote, resolution)
      select ${c.table}, ${c.rowId}, ${c.op}, to_jsonb(t), ${json}::text::jsonb, 'head_office' from ${table} t
      where (${pk}) in (select ${pk} from ${incoming}) and ${differs}`);
  }
  if (c.op === 'delete') {
    if (!siteToHq) await tx.execute(sql`delete from ${table} where (${pk}) in (select ${pk} from ${incoming})`);
    return;
  }
  // Generated columns are captured with the row but cannot be inserted.
  const generated = await tx.execute(sql`select attname as name from pg_attribute
    where attrelid = to_regclass(${c.table}) and attgenerated <> ''`);
  const skip = new Set(generated.map((g) => String(g.name)));
  const columns = Object.keys(c.row).filter((n) => !skip.has(n));
  const rest = columns.filter((n) => !pkNames.includes(n));
  // Append-only tables reject any UPDATE statement, even one that matches no row.
  const locked = await tx.execute(sql`select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = to_regclass(${c.table}) and p.proname = 'forbid_change'`);
  const action = isKey || siteToHq || locked.length > 0 || rest.length === 0
    ? sql`do nothing`
    : sql`do update set ${sql.join(rest.map((n) => sql`${sql.identifier(n)} = excluded.${sql.identifier(n)}`), sql`, `)}`;
  // A redacted private key arrives absent; the column is NOT NULL.
  const extra = isKey;
  await tx.execute(sql`insert into ${table} (${names(columns)}${extra ? sql`, encrypted_private_key` : sql``})
    select ${names(columns)}${extra ? sql`, ''` : sql``} from ${incoming} on conflict ${isKey ? sql`` : sql`(${pk})`} ${action}`);
}

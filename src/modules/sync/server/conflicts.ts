import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { writeAudit } from '@/modules/audit/server';
import { classify } from '../config';
import { actionsFor, type ConflictAction, type ServerRole } from '../conflicts';

export class ConflictError extends Error {
  readonly params = {};
  constructor(public code: 'conflict_resolved' | 'resolve_protected' | 'resolve_failed', public status = 409) { super(code); }
}

const OUTCOME: Record<ConflictAction, string> = { keep_head_office: 'head_office', send_to_head_office: 'sent_to_head_office', use_plant: 'plant' };

/** Writes the plant's version as an ordinary head-office change, so that sync carries it to the plant. */
async function applyPlantRow(tx: Tx, name: string, op: string, row: Record<string, unknown>) {
  const table = sql.identifier(name);
  const incoming = sql`jsonb_populate_record(null::${table}, ${JSON.stringify(row)}::text::jsonb)`;
  const keys = await tx.execute(sql`select a.attname as name from pg_index i join pg_attribute a
    on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = to_regclass(${name}) and i.indisprimary`);
  const pkNames = keys.map((k) => String(k.name));
  const names = (list: string[]) => sql.join(list.map((n) => sql.identifier(n)), sql`, `);
  const pk = names(pkNames);
  if (op === 'delete') {
    await tx.execute(sql`delete from ${table} where (${pk}) in (select ${pk} from ${incoming})`);
    return;
  }
  const generated = await tx.execute(sql`select attname as name from pg_attribute
    where attrelid = to_regclass(${name}) and attgenerated <> ''`);
  const skip = new Set(generated.map((g) => String(g.name)));
  const columns = Object.keys(row).filter((n) => !skip.has(n));
  const sets = columns.filter((n) => !pkNames.includes(n)).map((n) => {
    if (n === 'updated_at') return sql`updated_at = now()`;
    // The settings version only moves forward, or an open settings screen could overwrite this silently.
    if (name === 'app_settings' && n === 'version') return sql`version = app_settings.version + 1`;
    return sql`${sql.identifier(n)} = excluded.${sql.identifier(n)}`;
  });
  const action = sets.length ? sql`do update set ${sql.join(sets, sql`, `)}` : sql`do nothing`;
  await tx.execute(sql`insert into ${table} (${names(columns)}) select ${names(columns)} from ${incoming} on conflict (${pk}) ${action}`);
}

export async function resolveConflict(tx: Tx, input: { id: string; action: ConflictAction }, ctx: {
  role: ServerRole; actor: { userId: string | null; label: string }; now: Date;
}) {
  const [c] = await tx.execute(sql`select table_name, row_id, op, local, remote, resolved_at from sync_conflicts
    where id = ${input.id}::uuid for update`);
  if (!c || c.resolved_at) throw new ConflictError('conflict_resolved');
  const name = String(c.table_name);
  if (classify(name) !== 'hq' || !actionsFor(ctx.role, name).includes(input.action)) throw new ConflictError('resolve_protected', 403);

  try {
    if (input.action === 'use_plant') await applyPlantRow(tx, name, String(c.op), c.remote as Record<string, unknown>);
    // Head office keeps its own copy on arrival and lists the difference, where it can be decided.
    if (input.action === 'send_to_head_office') await tx.execute(sql`insert into sync_outbox (table_name, row_id, op, row)
      select table_name, row_id, op, local from sync_conflicts where id = ${input.id}::uuid`);
  } catch {
    throw new ConflictError('resolve_failed');
  }
  await tx.execute(sql`update sync_conflicts set resolution = ${OUTCOME[input.action]}, resolved_by = ${ctx.actor.userId}::uuid,
    resolved_at = ${ctx.now.toISOString()}::timestamptz where id = ${input.id}::uuid`);
  await writeAudit(tx, {
    action: 'sync.conflict_resolved', entityType: 'sync_conflict', entityId: input.id, actor: ctx.actor, at: ctx.now,
    summary: { table: name, rowId: String(c.row_id), choice: input.action },
  });
  return { id: input.id };
}

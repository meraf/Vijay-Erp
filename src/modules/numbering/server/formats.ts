import { writeAudit } from '@/modules/audit/server';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkFormat, isFormatKey, normalizeFormat, NUMBER_FORMAT_KEYS, numberFormatInput, sameFormat, type NumberFormatRow } from '../lib/formats';
import type { ResetPolicy } from '../lib/template';
import { previewNumber } from './index';

export class NumberingError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) { super(code); this.name = 'NumberingError'; }
}

export interface NumberingCtx {
  actor: { userId: string | null; label: string; can?: (permission: string) => boolean };
  now?: Date; ip?: string | null; mutationId?: string | null;
}

interface Raw { key: string; prefix: string; template: string; reset: ResetPolicy; used: boolean }
const SELECT = sql`SELECT f.key, f.prefix, f.template, f.reset_policy AS "reset", EXISTS (SELECT 1 FROM number_sequences s WHERE s.key = f.key) AS used FROM number_formats f`;

/** The editable formats in editor order with the number each would hand out next (not consumed). */
export async function listFormats(tx: Executor, now: Date = new Date()): Promise<NumberFormatRow[]> {
  const all = await rows<Raw>(tx, sql`${SELECT}`);
  const byKey = new Map(all.map((r) => [r.key, r]));
  const out: NumberFormatRow[] = [];
  for (const key of NUMBER_FORMAT_KEYS) {
    const r = byKey.get(key);
    if (!r) continue;
    out.push({ key, prefix: r.prefix, template: r.template, reset: r.reset, used: r.used, nextNumber: await previewNumber(tx, key, now) });
  }
  return out;
}

/** Saves one format (needs `settings.manage`), audited. Numbers already issued keep their text. */
export async function updateFormat(tx: Executor, key: string, input: unknown, ctx: NumberingCtx): Promise<NumberFormatRow> {
  if (!(ctx.actor.can?.('settings.manage') ?? false)) throw new NumberingError('permission_denied', {}, 403);
  if (!isFormatKey(key)) throw new NumberingError('format_not_found', { key }, 404);
  const parsed = numberFormatInput.safeParse(input);
  if (!parsed.success) throw new NumberingError('format_invalid', { field: String(parsed.error.issues[0]?.path[0] ?? '') });
  const next = normalizeFormat(parsed.data);
  const problem = checkFormat(next);
  if (problem) throw new NumberingError(problem);
  const now = ctx.now ?? new Date();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`numbering:${key}`}))`);
  const before = await one<Raw>(tx, sql`${SELECT} WHERE f.key = ${key}`);
  if (!before) throw new NumberingError('format_not_found', { key }, 404);
  if (!sameFormat(next, { prefix: before.prefix, template: before.template, reset: before.reset })) {
    await tx.execute(sql`UPDATE number_formats SET prefix = ${next.prefix}, template = ${next.template}, reset_policy = ${next.reset} WHERE key = ${key}`);
    await writeAudit(tx, {
      action: 'numbering.update', entityType: 'number_formats', entityId: key,
      before: { prefix: before.prefix, template: before.template, reset: before.reset }, after: next, summary: { key },
      actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
    });
  }
  const row = (await listFormats(tx, now)).find((r) => r.key === key);
  return row!;
}

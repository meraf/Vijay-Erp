import { partyData } from '../lib/csv';
import { normalizeParty } from '../lib/rules';
import { escapeLikeParam } from './like';
import { issuesToErrors, partyCreateSchema, type PartyInput, type PartyListQuery, type PartyPatch } from '../lib/schemas';
import type { PartyData, PartyRecord, PartySlim } from '../lib/types';
import { MasterdataError } from './errors';
import type { Page } from './items';
import { audit, dbArray, newId, one, rows, sql, throwFirst, type Ctx, type Executor } from './shared';

const PARTY_SELECT = sql`p.id, p.code::text AS code, p.type, p.names, p.contact_person AS "contactPerson", p.phones, p.email, p.address,
  p.tax_ids AS "taxIds", p.notes, p.is_active AS "isActive", p.created_at::text AS "createdAt", p.updated_at::text AS "updatedAt"`;
const SORTS = { code: sql`p.code`, name: sql`lower(p.names->>'en')`, type: sql`p.type`, updated: sql`p.updated_at` } as const;

/** Roles without `masterdata.manage` get names and codes only (no contact person, phones, e-mail, address, tax ids). */
export const slimParty = (p: PartyRecord): PartySlim => ({ id: p.id, code: p.code, type: p.type, names: p.names, isActive: p.isActive });

export async function listParties(tx: Executor, q: PartyListQuery): Promise<Page<PartyRecord>> {
  const where = [sql`TRUE`];
  if (q.q) { const like = escapeLikeParam(q.q); where.push(sql`(p.code::text ILIKE ${like} OR p.names::text ILIKE ${like} OR p.contact_person ILIKE ${like})`); }
  if (q.type) where.push(sql`p.type = ${q.type}`);
  if (q.status !== 'all') where.push(sql`p.is_active = ${q.status === 'active'}`);
  const cond = sql.join(where, sql` AND `);
  const order = q.dir === 'desc' ? sql`DESC` : sql`ASC`;
  const total = Number((await one<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM parties p WHERE ${cond}`))?.n ?? 0);
  const list = await rows<PartyRecord>(tx, sql`SELECT ${PARTY_SELECT} FROM parties p WHERE ${cond} ORDER BY ${SORTS[q.sort]} ${order}, p.code ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return { rows: list, total, page: q.page, pageSize: q.pageSize };
}

export const allParties = (tx: Executor) => rows<PartyRecord>(tx, sql`SELECT ${PARTY_SELECT} FROM parties p ORDER BY p.code`);

export async function getParty(tx: Executor, id: string): Promise<PartyRecord> {
  const r = await one<PartyRecord>(tx, sql`SELECT ${PARTY_SELECT} FROM parties p WHERE p.id = ${id}::uuid`);
  if (!r) throw new MasterdataError('party_not_found', {}, 404);
  return r;
}

async function assertCodeFree(tx: Executor, code: string, exceptId?: string) {
  const dup = await one(tx, sql`SELECT 1 FROM parties WHERE code = ${code} AND id <> ${exceptId ?? '00000000-0000-0000-0000-000000000000'}::uuid`);
  if (dup) throw new MasterdataError('code_taken', { field: 'code', code }, 409);
}

export async function insertParty(tx: Executor, d: PartyData, active = true): Promise<string> {
  const id = newId();
  await tx.execute(sql`
    INSERT INTO parties (id, code, type, names, contact_person, phones, email, address, tax_ids, notes, is_active)
    VALUES (${id}::uuid, ${d.code}, ${d.type}, ${JSON.stringify(d.names)}::jsonb, ${d.contactPerson}, ${dbArray(d.phones)}, ${d.email}, ${d.address},
      ${JSON.stringify(d.taxIds)}::jsonb, ${d.notes}, ${active})`);
  return id;
}

export async function updatePartyRow(tx: Executor, id: string, d: PartyData, active?: boolean | null): Promise<void> {
  await tx.execute(sql`
    UPDATE parties SET code = ${d.code}, type = ${d.type}, names = ${JSON.stringify(d.names)}::jsonb, contact_person = ${d.contactPerson}, phones = ${dbArray(d.phones)},
      email = ${d.email}, address = ${d.address}, tax_ids = ${JSON.stringify(d.taxIds)}::jsonb, notes = ${d.notes}${active === null || active === undefined ? sql`` : sql`, is_active = ${active}`}
    WHERE id = ${id}::uuid`);
}

export async function createParty(tx: Executor, input: PartyInput, ctx: Ctx): Promise<PartyRecord> {
  const checked = partyCreateSchema.safeParse(input);
  if (!checked.success) throwFirst(issuesToErrors(checked.error));
  const data = normalizeParty(checked.data!);
  await assertCodeFree(tx, data.code);
  const id = await insertParty(tx, data);
  const created = await getParty(tx, id);
  await audit(tx, ctx, { action: 'masterdata.party.create', entityType: 'party', entityId: id, summary: { code: data.code }, after: partyData(created) });
  return created;
}

export async function updateParty(tx: Executor, id: string, patch: PartyPatch, ctx: Ctx): Promise<PartyRecord> {
  const before = await getParty(tx, id);
  const merged: Record<string, unknown> = { ...partyData(before) };
  for (const [k, v] of Object.entries(patch)) merged[k] = v;
  for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k];
  const checked = partyCreateSchema.safeParse(merged);
  if (!checked.success) throwFirst(issuesToErrors(checked.error));
  const data = normalizeParty(checked.data!);
  if (data.code.toLowerCase() === before.code.toLowerCase()) data.code = before.code;
  if (JSON.stringify(data) === JSON.stringify(partyData(before))) return before;
  if (data.code !== before.code) await assertCodeFree(tx, data.code, id);
  await updatePartyRow(tx, id, data);
  const after = await getParty(tx, id);
  await audit(tx, ctx, { action: 'masterdata.party.update', entityType: 'party', entityId: id, summary: { code: data.code }, before: partyData(before), after: partyData(after) });
  return after;
}

/** Parties are switched off, never deleted: weighbridge tickets and documents keep pointing at them. */
export async function deactivateParty(tx: Executor, id: string, active: boolean, ctx: Ctx): Promise<PartyRecord> {
  const before = await getParty(tx, id);
  if (before.isActive === active) return before;
  await tx.execute(sql`UPDATE parties SET is_active = ${active} WHERE id = ${id}::uuid`);
  const after = await getParty(tx, id);
  await audit(tx, ctx, { action: active ? 'masterdata.party.activate' : 'masterdata.party.deactivate', entityType: 'party', entityId: id, summary: { code: before.code }, before: { isActive: before.isActive }, after: { isActive: active } });
  return after;
}

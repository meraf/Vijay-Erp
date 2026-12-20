import { apiRoute } from '@/lib/api/route';
import {
  adjustSchema, alertRuleParams, alertRuleSchema, cancelCountSchema, countsQuery, dispatchSchema, idParams, ledgerQuery, lotsQuery, movementsQuery,
  reasonCreateSchema, reasonPatchSchema, reasonsQuery, receiveSchema, stockQuery,
} from '../lib/api-schemas';
import { countCreateSchema, countEntriesSchema, reverseSchema } from '../lib/schema';
import { InventoryError } from '../lib/types';
import {
  approveCount, cancelCount, createCountSession, getCountSession, recordCounts, reopenCount, startCount, submitCount, type CountContext,
} from './counts';
import { afterDispatch, assertDispatchable } from './dispatch-guard';
import { postStockMovement, reverseMovement, type PostMovementInput } from './ledger';
import {
  assertAttachments, countLineItems, createReasonCode, deleteAlertRule, getMovement, itemLedger, listAlertRules, listCountSessions, listLotsPage, listMovements,
  listReasonCodes, saveAlertRule, stockOverview, updateReasonCode,
} from './queries';
import { one, sql, type Executor } from './sql';

/**
 * Every handler runs through `apiRoute`: session, permission, zod, idempotency (`X-Client-Mutation-Id`), one transaction for writes
 * and the `{ ok, data | error }` envelope. Business failures are `InventoryError`s, translated by the UI as `inventory.errors.<code>`.
 */
const VIEW = { permission: 'inventory.view' } as const;
const write = (permission: string) => ({ permission, withTx: true }) as const;

type Ctx = { actor: PostMovementInput['actor']; now: Date; mutationId: string | null };
const countCtx = (c: Ctx): CountContext => ({ actor: c.actor, now: c.now, clientMutationId: c.mutationId });

/** True when this client mutation was already posted: a replay must not hit the dispatch guard again (the stock is gone). */
async function alreadyPosted(tx: Executor, mutationId: string | null): Promise<boolean> {
  if (!mutationId) return false;
  return !!(await one(tx, sql`SELECT 1 FROM stock_movements WHERE client_mutation_id = ${mutationId}::uuid`));
}

// ---------- reads ----------
/** GET /api/inventory/stock?q&type&level&sort&dir&page&pageSize -> items with on-hand, minimum and level, plus totals by type. */
export const stockRoute = apiRoute({ ...VIEW, query: stockQuery }, (c) => stockOverview(c.tx, c.query));
/** GET /api/inventory/items/[id]/ledger?from&to&batchId&page&pageSize -> movements, newest first, each with the running balance. */
export const itemLedgerRoute = apiRoute({ ...VIEW, params: idParams, query: ledgerQuery }, (c) => itemLedger(c.tx, c.params.id, c.query));
export const movementsListRoute = apiRoute({ ...VIEW, query: movementsQuery }, (c) => listMovements(c.tx, c.query));
export const movementGetRoute = apiRoute({ ...VIEW, params: idParams }, (c) => getMovement(c.tx, c.params.id));
export const lotsListRoute = apiRoute({ ...VIEW, query: lotsQuery }, (c) => listLotsPage(c.tx, c.query));
export const reasonsListRoute = apiRoute({ ...VIEW, query: reasonsQuery }, (c) => listReasonCodes(c.tx, c.query));
export const alertRulesListRoute = apiRoute(VIEW, (c) => listAlertRules(c.tx));

// ---------- movements ----------
/** POST /api/inventory/movements/receive. `inventory.receive`. Scrap by hand needs `inventory.override_weighbridge` (checked by the engine). */
export const receiveRoute = apiRoute({ ...write('inventory.receive'), body: receiveSchema, successStatus: 201 }, async (c) => {
  await assertAttachments(c.tx, c.body.attachments);
  return postStockMovement(c.tx, { ...c.body, actor: c.actor, clientMutationId: c.mutationId, now: c.now });
});

/** POST /api/inventory/movements/dispatch. `inventory.dispatch`. Guards run first and batch statuses follow, all in one transaction. */
export const dispatchRoute = apiRoute({ ...write('inventory.dispatch'), body: dispatchSchema, successStatus: 201 }, async (c) => {
  await assertAttachments(c.tx, c.body.attachments);
  if (!(await alreadyPosted(c.tx, c.mutationId))) {
    await assertDispatchable(c.tx, [{ itemId: c.body.itemId, quantity: c.body.quantity, unit: c.body.unit, batchId: c.body.batchId ?? null }]);
  }
  const result = await postStockMovement(c.tx, { ...c.body, actor: c.actor, clientMutationId: c.mutationId, now: c.now });
  if (!result.replayed) await afterDispatch(c.tx, result.movements, { actor: c.actor, now: c.now });
  return result;
});

/** POST /api/inventory/movements/adjust. `inventory.adjust`. Needs a reason code and a note. */
export const adjustRoute = apiRoute({ ...write('inventory.adjust'), body: adjustSchema, successStatus: 201 }, async (c) => {
  await assertAttachments(c.tx, c.body.attachments);
  return postStockMovement(c.tx, { ...c.body, actor: c.actor, clientMutationId: c.mutationId, now: c.now });
});

/** POST /api/inventory/movements/[id]/reverse { reason, reasonCodeId? }. `inventory.reverse`. */
export const reverseRoute = apiRoute({ ...write('inventory.reverse'), params: idParams, body: reverseSchema, successStatus: 201 }, async (c) => {
  const movement = await reverseMovement(c.tx, c.params.id, c.body.reason, { actor: c.actor, reasonCodeId: c.body.reasonCodeId, clientMutationId: c.mutationId, now: c.now });
  await afterDispatch(c.tx, [movement], { actor: c.actor, now: c.now });
  return movement;
});

// ---------- counts ----------
export const countsListRoute = apiRoute({ ...VIEW, query: countsQuery }, (c) => listCountSessions(c.tx, c.query));
export const countCreateRoute = apiRoute({ ...write('inventory.count'), body: countCreateSchema, successStatus: 201 }, (c) => createCountSession(c.tx, c.body, countCtx(c)));

/** Session with its lines. In a blind count the expected quantities stay hidden from counters until the count is submitted. */
export const countGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const found = await getCountSession(c.tx, c.params.id);
  if (!found) throw new InventoryError('count_not_found', {}, 404);
  const hide = found.session.blind && (found.session.status === 'draft' || found.session.status === 'counting') && !c.actor.can('inventory.count_approve');
  const items = await countLineItems(c.tx, found.lines.map((l) => l.itemId));
  return {
    session: found.session,
    blindHidden: hide,
    lines: found.lines.map((l) => ({ ...l, snapshotQty: hide ? null : l.snapshotQty, variance: hide ? null : l.variance, item: items.get(l.itemId) ?? null })),
  };
});
export const countStartRoute = apiRoute({ ...write('inventory.count'), params: idParams }, (c) => startCount(c.tx, c.params.id, countCtx(c)));
export const countRecordRoute = apiRoute({ ...write('inventory.count'), params: idParams, body: countEntriesSchema }, (c) => recordCounts(c.tx, c.params.id, c.body, countCtx(c)));
export const countSubmitRoute = apiRoute({ ...write('inventory.count'), params: idParams }, (c) => submitCount(c.tx, c.params.id, countCtx(c)));
export const countReopenRoute = apiRoute({ ...write('inventory.count_approve'), params: idParams }, (c) => reopenCount(c.tx, c.params.id, countCtx(c)));
export const countApproveRoute = apiRoute({ ...write('inventory.count_approve'), params: idParams }, (c) => approveCount(c.tx, c.params.id, countCtx(c)));
export const countCancelRoute = apiRoute({ ...write('inventory.count'), params: idParams, body: cancelCountSchema }, (c) => cancelCount(c.tx, c.params.id, c.body.reason, countCtx(c)));

// ---------- alert rules and reason codes ----------
/** PUT /api/inventory/alert-rules { itemId?, minLevel, notifyRoles, isActive }: no `itemId` edits the default rule. `inventory.alerts`. */
export const alertRuleSaveRoute = apiRoute({ ...write('inventory.alerts'), body: alertRuleSchema }, (c) => saveAlertRule(c.tx, c.body, c));
export const alertRuleDeleteRoute = apiRoute({ ...write('inventory.alerts'), params: alertRuleParams }, (c) => deleteAlertRule(c.tx, c.params.id, c));
export const reasonCreateRoute = apiRoute({ ...write('inventory.settings'), body: reasonCreateSchema, successStatus: 201 }, (c) => createReasonCode(c.tx, c.body, c));
export const reasonUpdateRoute = apiRoute({ ...write('inventory.settings'), params: idParams, body: reasonPatchSchema }, (c) => updateReasonCode(c.tx, c.params.id, c.body, c));

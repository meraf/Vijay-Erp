import { z } from 'zod';
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { etagMatches } from '@/modules/files/lib/purposes';
import { itemsToCsv, partiesToCsv, templateCsv, type OnExisting } from '../lib/csv';
import { columnLabels, asLocale } from '../lib/messages';
import {
  activeBody, categoryListQuery, categoryPatchSchema, categorySchema, idParams, itemCreateSchema, itemListQuery, itemPatchSchema,
  partyCreateSchema, partyListQuery, partyPatchSchema, unitCreateSchema, unitParams, unitPatchSchema,
} from '../lib/schemas';
import { createItemCategory, getItemCategory, listItemCategories, setItemCategoryActive, updateItemCategory } from './categories';
import { importCsv } from './import';
import { allItems, createItem, deactivateItem, getItem, listItems, updateItem } from './items';
import { allParties, createParty, deactivateParty, getParty, listParties, slimParty, updateParty } from './parties';
import { buildSnapshot } from './snapshot';
import { createUnit, listUnits, updateUnit } from './units';

const VIEW = { permission: 'masterdata.view' } as const;
const MANAGE = { permission: 'masterdata.manage', withTx: true } as const;
const ctxOf = (c: { actor: { userId: string | null; label: string; can: (p: string) => boolean }; now: Date; ip: string; mutationId: string | null }) =>
  ({ actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId });

// ---- items ----
/** GET /api/masterdata/items?q&type&categoryId&status&sort&dir&page&pageSize -> { rows, total, page, pageSize }. `masterdata.view`. */
export const itemsListRoute = apiRoute({ ...VIEW, query: itemListQuery }, (c) => listItems(c.tx, c.query));
/** POST /api/masterdata/items. `masterdata.manage`. Answers the created item (201). */
export const itemsCreateRoute = apiRoute({ ...MANAGE, body: itemCreateSchema, successStatus: 201 }, (c) => createItem(c.tx, c.body, ctxOf(c)));
export const itemGetRoute = apiRoute({ ...VIEW, params: idParams }, (c) => getItem(c.tx, c.params.id));
/** PATCH /api/masterdata/items/[id]: only the sent fields change; `null` clears an optional field. */
export const itemUpdateRoute = apiRoute({ ...MANAGE, params: idParams, body: itemPatchSchema }, (c) => updateItem(c.tx, c.params.id, c.body, ctxOf(c)));
/** PUT /api/masterdata/items/[id]/active { active }: items are switched off, never deleted. */
export const itemActiveRoute = apiRoute({ ...MANAGE, params: idParams, body: activeBody }, (c) => deactivateItem(c.tx, c.params.id, c.body.active, ctxOf(c)));

// ---- categories ----
export const categoriesListRoute = apiRoute({ ...VIEW, query: categoryListQuery }, (c) => listItemCategories(c.tx, c.query.status));
export const categoriesCreateRoute = apiRoute({ ...MANAGE, body: categorySchema, successStatus: 201 }, (c) => createItemCategory(c.tx, c.body, ctxOf(c)));
export const categoryGetRoute = apiRoute({ ...VIEW, params: idParams }, (c) => getItemCategory(c.tx, c.params.id));
export const categoryUpdateRoute = apiRoute({ ...MANAGE, params: idParams, body: categoryPatchSchema }, (c) => updateItemCategory(c.tx, c.params.id, c.body, ctxOf(c)));
export const categoryActiveRoute = apiRoute({ ...MANAGE, params: idParams, body: activeBody }, (c) => setItemCategoryActive(c.tx, c.params.id, c.body.active, ctxOf(c)));

// ---- parties ----
/** Contact data is only returned to `masterdata.manage`; other roles get code, type, names and status. */
export const partiesListRoute = apiRoute({ ...VIEW, query: partyListQuery }, async (c) => {
  const page = await listParties(c.tx, c.query);
  return c.actor.can('masterdata.manage') ? page : { ...page, rows: page.rows.map(slimParty) };
});
export const partiesCreateRoute = apiRoute({ ...MANAGE, body: partyCreateSchema, successStatus: 201 }, (c) => createParty(c.tx, c.body, ctxOf(c)));
export const partyGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const party = await getParty(c.tx, c.params.id);
  return c.actor.can('masterdata.manage') ? party : slimParty(party);
});
export const partyUpdateRoute = apiRoute({ ...MANAGE, params: idParams, body: partyPatchSchema }, (c) => updateParty(c.tx, c.params.id, c.body, ctxOf(c)));
export const partyActiveRoute = apiRoute({ ...MANAGE, params: idParams, body: activeBody }, (c) => deactivateParty(c.tx, c.params.id, c.body.active, ctxOf(c)));

// ---- units ----
export const unitsListRoute = apiRoute(VIEW, (c) => listUnits(c.tx));
export const unitsCreateRoute = apiRoute({ ...MANAGE, body: unitCreateSchema, successStatus: 201 }, (c) => createUnit(c.tx, c.body, ctxOf(c)));
/** PATCH /api/masterdata/units/[code] { names?, factor? }: built-in units may get names, never a new factor. */
export const unitUpdateRoute = apiRoute({ ...MANAGE, params: unitParams, body: unitPatchSchema }, (c) => updateUnit(c.tx, c.params.code, c.body, ctxOf(c)));

// ---- CSV ----
const kind = z.enum(['items', 'parties']);
const localeQuery = z.object({ kind, locale: z.string().max(5).optional() });
const csvResponse = (text: string, name: string) =>
  new Response(text, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** GET /api/masterdata/template?kind=items|parties&locale=: the header row in the reader's language. */
export const templateRoute = apiRoute({ ...VIEW, query: localeQuery }, async (c) => {
  const locale = asLocale(c.query.locale);
  return csvResponse(templateCsv(c.query.kind, locale, columnLabels()), `${c.query.kind}-template-${locale}.csv`);
});

/** GET /api/masterdata/export?kind=&locale=: every row, re-importable. Parties carry contact data, so they need `masterdata.manage`. */
export const exportRoute = apiRoute({ ...VIEW, query: localeQuery }, async (c) => {
  const locale = asLocale(c.query.locale);
  if (c.query.kind === 'parties') {
    if (!c.actor.can('masterdata.manage')) throw new AppError('forbidden', { permission: 'masterdata.manage' }, 403);
    return csvResponse(partiesToCsv(await allParties(c.tx), locale, columnLabels()), `parties-${locale}.csv`);
  }
  const categories = new Map((await listItemCategories(c.tx)).map((cat) => [cat.id, cat.names.en ?? '']));
  return csvResponse(itemsToCsv(await allItems(c.tx), locale, columnLabels(), (id) => (id ? (categories.get(id) ?? '') : '')), `items-${locale}.csv`);
});

const importBody = z.object({
  kind, csv: z.string().max(1_200_000),
  /** false: check only and answer the preview. true: write everything in one transaction or nothing. */
  commit: z.boolean().default(false),
  onExisting: z.enum(['update', 'skip', 'error'] satisfies OnExisting[]).default('update'),
}).strict();
/** POST /api/masterdata/import { kind, csv, commit?, onExisting? }. `masterdata.manage`. A preview writes nothing. */
export const importRoute = apiRoute({ ...MANAGE, body: importBody, maxBodyBytes: 1_500_000, idempotent: true }, (c) =>
  importCsv(c.tx, c.body.kind, c.body.csv, { commit: c.body.commit, onExisting: c.body.onExisting }, ctxOf(c)));

// ---- snapshot ----
/**
 * GET /api/masterdata/snapshot -> data: { items, parties, units, categories, settings } with an ETag.
 * `If-None-Match` with the same tag answers 304. Contact data of parties only for `masterdata.manage`.
 */
export const snapshotRoute = apiRoute(VIEW, async (c) => {
  const { data, etag } = await buildSnapshot(c.tx, c.actor.can);
  const headers = { ETag: etag, 'Cache-Control': 'private, no-cache', Vary: 'Cookie' };
  if (etagMatches(c.request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  return Response.json({ ok: true, data }, { headers });
});

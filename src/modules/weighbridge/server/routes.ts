import { z } from 'zod';
import { db } from '@/db/client';
import { apiRoute } from '@/lib/api/route';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting } from '@/modules/settings/server';
import { DRIVER_SORTS, DRIVER_STATUSES, STATUSES, TRANSACTION_TYPES, VEHICLE_SORTS, WeighbridgeError } from '../lib/constants';
import { cancelSchema, closeSchema, detailsSchema, driverSchema, openSchema, overrideSchema, passSchema, vehicleSchema, verifySchema } from '../lib/schema';
import { weighbridgeSettingsSchema } from '../lib/settings';
import { closeTransaction } from './close';
import { getTransaction } from './detail';
import { overrideFlags, recordPass, verifyPass } from './passes';
import { loadWeighbridgeSettings, saveWeighbridgeSettings } from './settings';
import { getTodaySummary } from './summary';
import { cancelTransaction, listOnSite, listTransactions, matchOnSite, openTransaction, updateDetails } from './transactions';
import { countDrivers, listDrivers, listVehicles, saveDriver, saveVehicle } from './vehicles';

/** Handlers behind /api/weighbridge/**. The services validate again and raise `WeighbridgeError`, which `apiRoute` maps to the envelope. */
const VIEW = { permission: 'weighbridge.view' } as const;
const write = <P extends string>(permission: P) => ({ permission, withTx: true }) as const;
const params = z.object({ id: z.uuid() });
const passParams = z.object({ passId: z.uuid() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const paging = { q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).max(100_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) };
const slice = (q: { page: number; pageSize: number }) => ({ limit: q.pageSize, offset: (q.page - 1) * q.pageSize });
const ctx = (c: { actor: Parameters<typeof openTransaction>[2]['actor']; now: Date }) => ({ actor: c.actor, now: c.now });
const zone = async () => (await getSetting<string>(db as never, LOCALIZATION_KEYS.timeZone)) || undefined;

const listQuery = z.object({
  ...paging,
  status: z.enum(STATUSES).optional(), type: z.enum(TRANSACTION_TYPES).optional(),
  partyId: z.uuid().optional(), itemId: z.uuid().optional(), vehicleId: z.uuid().optional(), driverId: z.uuid().optional(), from: day, to: day,
  sort: z.enum(['opened_at', 'closed_at', 'report_no', 'net_kg', 'status']).default('opened_at'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});

export const listRoute = apiRoute({ ...VIEW, query: listQuery }, async (c) => {
  const { page, pageSize, sort, direction, ...filters } = c.query;
  const found = await listTransactions(filters, { ...slice(c.query), sort, direction, timeZone: await zone(), tx: c.tx });
  return { ...found, page, pageSize };
});
export const openRoute = apiRoute({ ...write('weighbridge.operate'), body: openSchema, successStatus: 201 }, (c) => openTransaction(c.tx, c.body, ctx(c)));
export const detailRoute = apiRoute({ ...VIEW, params }, async (c) => {
  const found = await getTransaction(c.params.id, { tx: c.tx });
  if (!found) throw new WeighbridgeError('transaction_not_found', {}, 404);
  return found;
});
export const updateRoute = apiRoute({ ...write('weighbridge.operate'), params, body: detailsSchema.omit({ transactionId: true }) }, (c) => updateDetails(c.tx, { ...c.body, transactionId: c.params.id }, ctx(c)));
export const passRoute = apiRoute({ ...write('weighbridge.operate'), params, body: passSchema.omit({ transactionId: true }), successStatus: 201 }, (c) => recordPass(c.tx, { ...c.body, transactionId: c.params.id }, ctx(c)));
export const verifyRoute = apiRoute({ ...write('weighbridge.operate'), params: passParams, body: verifySchema.omit({ passId: true }) }, (c) => verifyPass(c.tx, { ...c.body, passId: c.params.passId }, ctx(c)));
export const overrideRoute = apiRoute({ ...write('weighbridge.override'), params, body: overrideSchema.omit({ transactionId: true }) }, (c) => overrideFlags(c.tx, { ...c.body, transactionId: c.params.id }, ctx(c)));
export const cancelRoute = apiRoute({ ...write('weighbridge.cancel'), params, body: cancelSchema.omit({ transactionId: true }) }, (c) => cancelTransaction(c.tx, { ...c.body, transactionId: c.params.id }, ctx(c)));
export const closeRoute = apiRoute({ ...write('weighbridge.close'), params, body: closeSchema.omit({ transactionId: true }) }, (c) => closeTransaction(c.tx, { ...c.body, transactionId: c.params.id }, ctx(c)));
export const onSiteRoute = apiRoute(VIEW, (c) => listOnSite({ tx: c.tx }));
export const matchRoute = apiRoute({ ...VIEW, query: z.object({ plate: z.string().trim().max(32).optional() }) }, (c) => matchOnSite(c.query.plate, { tx: c.tx }));
export const summaryRoute = apiRoute(VIEW, async (c) => getTodaySummary({ tx: c.tx, now: c.now, timeZone: await zone() }));
const direction = z.enum(['asc', 'desc']).default('desc');
export const vehiclesRoute = apiRoute({ ...VIEW, query: z.object({ ...paging, partyId: z.uuid().optional(), sort: z.enum(VEHICLE_SORTS).default('last_seen'), direction }) }, async (c) => ({
  ...(await listVehicles({ q: c.query.q, partyId: c.query.partyId }, { ...slice(c.query), sort: c.query.sort, direction: c.query.direction, tx: c.tx })), page: c.query.page, pageSize: c.query.pageSize,
}));
export const vehicleSaveRoute = apiRoute({ ...write('weighbridge.operate'), body: vehicleSchema }, (c) => saveVehicle(c.tx, c.body, ctx(c)));
export const driversRoute = apiRoute({ ...VIEW, query: z.object({ ...paging, status: z.enum(DRIVER_STATUSES).default('active'), sort: z.enum(DRIVER_SORTS).default('last_seen'), direction }) }, async (c) => {
  const { q, status, sort, page, pageSize } = c.query;
  return {
    rows: await listDrivers({ q, status, sort, direction: c.query.direction, ...slice(c.query), tx: c.tx }),
    total: await countDrivers({ q, status }, { tx: c.tx }), page, pageSize,
  };
});
export const driverSaveRoute = apiRoute({ ...write('weighbridge.operate'), body: driverSchema }, (c) => saveDriver(c.tx, c.body, ctx(c)));
export const settingsGetRoute = apiRoute(VIEW, (c) => loadWeighbridgeSettings(c.tx));
export const settingsSaveRoute = apiRoute({ ...write('weighbridge.settings'), body: weighbridgeSettingsSchema }, (c) => saveWeighbridgeSettings(c.tx, c.body, ctx(c)));

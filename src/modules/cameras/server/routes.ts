import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { AppError } from '@/lib/api/errors';
import { db, type Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, rows, sql } from '@/modules/inventory/server/sql';
import { getSetting } from '@/modules/settings/server';
import { DEFAULT_PURPOSE } from '../lib/slots';
import { assignmentSchema, beatSchema, eventSchema, slotSchema, stationSchema } from '../lib/schemas';

const view = 'cameras.view', configure = 'cameras.configure';
const idParams = z.object({ id: z.string().uuid() });
const slotParams = idParams.extend({ slot: slotSchema });
type Who = { userId: string | null; label: string };
const audit = (tx: Tx, action: string, entityId: string, actor: Who, at: Date, before?: unknown, after?: unknown) =>
  writeAudit(tx, { action, entityType: 'station', entityId, actor, at, before, after });
async function station(tx: Tx, id: string) {
  const found = await one(tx, sql`SELECT id, name, kind FROM stations WHERE id = ${id} FOR UPDATE`);
  if (!found) throw new AppError('station_not_found', {}, 404);
  return found;
}
const logEvent = (tx: Tx, id: string, slot: string | null, event: string, fp: string, at: Date) =>
  tx.execute(sql`INSERT INTO camera_events (id, station_id, slot, event, device_fingerprint, created_at) VALUES (${newId()}, ${id}, ${slot}, ${event}, ${fp}, ${at.toISOString()}::timestamptz)`);

export const stationsList = apiRoute({ permission: view }, async () => rows(db, sql`SELECT id, name, kind FROM stations ORDER BY name, id`));
export const stationCreate = apiRoute({ permission: configure, body: stationSchema, withTx: true, successStatus: 201 }, async ({ tx, body, actor, now }) => {
  const row = { id: newId(), ...body };
  await tx.execute(sql`INSERT INTO stations (id, name, kind) VALUES (${row.id}, ${row.name}, ${row.kind})`);
  await audit(tx, 'station.create', row.id, actor, now, undefined, row);
  return row;
});
export const stationUpdate = apiRoute({ permission: configure, body: stationSchema, params: idParams, withTx: true }, async ({ tx, body, params, actor, now }) => {
  const before = await station(tx, params.id);
  await tx.execute(sql`UPDATE stations SET name = ${body.name}, kind = ${body.kind} WHERE id = ${params.id}`);
  const after = { id: params.id, ...body };
  await audit(tx, 'station.update', params.id, actor, now, before, after);
  return after;
});
/** A station with camera history is kept, so the event log stays readable. */
export const stationDelete = apiRoute({ permission: configure, params: idParams, withTx: true }, async ({ tx, params, actor, now }) => {
  const before = await station(tx, params.id);
  const used = await one(tx, sql`SELECT 1 AS x FROM camera_events WHERE station_id = ${params.id} UNION ALL SELECT 1 FROM camera_assignments WHERE station_id = ${params.id} LIMIT 1`);
  if (used) throw new AppError('station_in_use', {}, 409);
  await tx.execute(sql`DELETE FROM stations WHERE id = ${params.id}`);
  await audit(tx, 'station.delete', params.id, actor, now, before);
  return { id: params.id };
});

export const assignmentsList = apiRoute({ permission: view, params: idParams }, async ({ params }) =>
  rows(db, sql`SELECT slot, source_type AS "sourceType", device_fingerprint AS fingerprint, display_name AS "displayName", config->>'url' AS url, purpose, roi, status, last_seen_at AS "lastSeenAt" FROM camera_assignments WHERE station_id = ${params.id}`));

export const assignmentSet = apiRoute({ permission: configure, body: assignmentSchema, params: slotParams, withTx: true }, async ({ tx, body, params, actor, now }) => {
  const { id, slot } = params;
  await station(tx, id);
  const taken = await one(tx, sql`SELECT 1 AS x FROM camera_assignments WHERE station_id = ${id} AND device_fingerprint = ${body.fingerprint} AND slot <> ${slot}`);
  if (taken) throw new AppError('camera_already_assigned', {}, 409);
  const before = await one(tx, sql`SELECT * FROM camera_assignments WHERE station_id = ${id} AND slot = ${slot}`);
  const purpose = body.purpose ?? (await getSetting<(typeof DEFAULT_PURPOSE)[typeof slot]>(tx, `cameras.purpose_${slot}`)) ?? DEFAULT_PURPOSE[slot];
  const roi = body.roi ? jsonb(body.roi) : sql`NULL`;
  await tx.execute(sql`INSERT INTO camera_assignments (id, station_id, slot, source_type, device_fingerprint, display_name, config, purpose, roi, status)
    VALUES (${newId()}, ${id}, ${slot}, ${body.sourceType}, ${body.fingerprint}, ${body.displayName}, ${jsonb(body.url ? { url: body.url } : {})}, ${purpose}, ${roi}, 'connecting')
    ON CONFLICT (station_id, slot) DO UPDATE SET source_type = EXCLUDED.source_type, device_fingerprint = EXCLUDED.device_fingerprint, display_name = EXCLUDED.display_name,
      config = EXCLUDED.config, purpose = EXCLUDED.purpose, roi = EXCLUDED.roi, status = 'connecting', last_seen_at = NULL`);
  await logEvent(tx, id, slot, 'assigned', body.fingerprint, now);
  const after = { slot, ...body, purpose };
  await audit(tx, 'camera.assign', id, actor, now, before, after);
  return after;
});
export const assignmentClear = apiRoute({ permission: configure, params: slotParams, withTx: true }, async ({ tx, params, actor, now }) => {
  await station(tx, params.id);
  const before = await one(tx, sql`DELETE FROM camera_assignments WHERE station_id = ${params.id} AND slot = ${params.slot} RETURNING *`);
  if (before) await audit(tx, 'camera.clear', params.id, actor, now, before);
  return { slot: params.slot };
});

/** Heartbeats are frequent status refreshes, so they are not audited. */
export const heartbeat = apiRoute({ anyOf: ['weighbridge.operate', 'cameras.configure'], body: beatSchema, withTx: true }, async ({ tx, body, now }) => {
  for (const s of body.slots) {
    const seen = s.status === 'connected' ? sql`${now.toISOString()}::timestamptz` : sql`last_seen_at`;
    await tx.execute(sql`UPDATE camera_assignments SET status = ${s.status}, last_seen_at = ${seen} WHERE station_id = ${body.stationId} AND slot = ${s.slot}`);
  }
  return { count: body.slots.length };
});
export const eventsList = apiRoute({ permission: view, query: z.object({ stationId: z.string().uuid(), limit: z.coerce.number().int().min(1).max(200).default(50) }) }, async ({ query }) =>
  rows(db, sql`SELECT id, slot, event, device_fingerprint AS fingerprint, created_at AS "createdAt" FROM camera_events WHERE station_id = ${query.stationId} ORDER BY created_at DESC LIMIT ${query.limit}`));
export const eventCreate = apiRoute({ anyOf: ['weighbridge.operate', 'cameras.configure'], body: eventSchema, withTx: true, successStatus: 201 }, async ({ tx, body, now }) => {
  await station(tx, body.stationId);
  await logEvent(tx, body.stationId, body.slot ?? null, body.event, body.fingerprint, now);
  return { logged: true };
});

export const cameraConfig = apiRoute({ permission: view }, async () => ({
  previewWidth: await getSetting<number>(db, 'cameras.preview_width'),
  previewFps: await getSetting<number>(db, 'cameras.preview_fps'),
  captureQuality: await getSetting<number>(db, 'cameras.capture_quality'),
  gatewayUrl: await getSetting<string>(db, 'cameras.gateway_url'),
}));

// Fingerprint terminals: registration, tokens and punch ingest. No image or template is ever received or stored.
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { getSetting } from '@/modules/settings/server';
import { CSV_SERIAL, deviceInput, deviceUpdateInput } from '../lib/devices';
import { ingestBody, newDeviceToken, punchDirection, timestampFresh, tokenHash, verifySignature, type SignedRequest } from '../lib/ingest';
import { zonedEpoch } from '../lib/windows';
import { AttendanceError, audit, need, nowOf, parse, plantZone, setting, type Ctx } from './common';
import { recomputeTouched } from './days';

export interface DeviceRow { id: string; serial: string; name: string; active: boolean; lastSeenAt: string | null; lastPunchAt: string | null; punches: number }

export async function listDevices(tx: Executor, ctx: Ctx) {
  need(ctx.actor, 'attendance.devices');
  const items = await rows<DeviceRow>(tx, sql`
    SELECT d.id, d.serial, d.name, d.active, d.last_seen_at AS "lastSeenAt",
      max(p.punched_at) AS "lastPunchAt", count(p.id)::int AS punches
    FROM attendance_devices d LEFT JOIN attendance_punches p ON p.device_id = d.id AND p.source = 'device'
    WHERE d.kind = 'fingerprint' GROUP BY d.id ORDER BY d.name, d.serial`);
  return {
    items,
    gatewayHost: (await getSetting<string>(tx, 'attendance.gateway_host')) ?? '',
    admsPort: await setting(tx, 'attendance.adms_port'),
  };
}

/** The token is returned once; only its hash is kept. */
export async function registerDevice(tx: Executor, input: unknown, ctx: Ctx) {
  need(ctx.actor, 'attendance.devices');
  const data = parse(deviceInput, input);
  const id = newId();
  const token = newDeviceToken();
  const made = await rows(tx, sql`INSERT INTO attendance_devices (id, serial, name, kind, token_hash)
    VALUES (${id}::uuid, ${data.serial}, ${data.name}, 'fingerprint', ${tokenHash(token)}) ON CONFLICT (serial) DO NOTHING RETURNING id`);
  if (!made.length) throw new AttendanceError('serial_in_use', { serial: data.serial }, 409);
  await audit(tx, ctx, 'attendance.device.register', 'attendance_device', id, { after: data });
  return { id, serial: data.serial, token };
}

async function findDevice(tx: Executor, id: string) {
  const device = await one<{ serial: string; name: string; active: boolean }>(tx, sql`
    SELECT serial, name, active FROM attendance_devices WHERE id = ${id}::uuid AND kind = 'fingerprint' FOR UPDATE`);
  if (!device) throw new AttendanceError('device_missing', {}, 404);
  return device;
}

export async function updateDevice(tx: Executor, id: string, input: unknown, ctx: Ctx) {
  need(ctx.actor, 'attendance.devices');
  const data = parse(deviceUpdateInput, input);
  const before = await findDevice(tx, id);
  await tx.execute(sql`UPDATE attendance_devices SET name = ${data.name}, active = ${data.active} WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'attendance.device.update', 'attendance_device', id, { before, after: data });
  return { id };
}

export async function rotateToken(tx: Executor, id: string, ctx: Ctx) {
  need(ctx.actor, 'attendance.devices');
  const device = await findDevice(tx, id);
  const token = newDeviceToken();
  await tx.execute(sql`UPDATE attendance_devices SET token_hash = ${tokenHash(token)} WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'attendance.device.token', 'attendance_device', id);
  return { id, serial: device.serial, token };
}

/** Safe to repeat: a punch is identified by terminal serial, PIN and time. Unknown PINs stay unmatched. */
export async function ingestPunches(tx: Executor, req: SignedRequest, now: Date) {
  const device = req.serial === CSV_SERIAL ? undefined : await one<{ id: string; hash: string; active: boolean }>(tx, sql`
    SELECT id, token_hash AS hash, active FROM attendance_devices WHERE serial = ${req.serial} AND kind = 'fingerprint' FOR UPDATE`);
  const signed = verifySignature(req, device?.hash ?? null);
  if (!signed || !device?.active) throw new AttendanceError('device_unauthorized', {}, 401);
  if (!timestampFresh(req.timestamp, now)) throw new AttendanceError('device_clock_skew', {}, 401);

  let json: unknown;
  try { json = JSON.parse(req.rawBody); } catch { throw new AttendanceError('invalid_input', { field: '' }); }
  const body = parse(ingestBody, json);
  if (body.serial !== req.serial) throw new AttendanceError('invalid_input', { field: 'serial' });

  const ctx: Ctx = { actor: { userId: null, label: `Terminal ${req.serial}` }, now };
  const zone = await plantZone(tx);
  const useKeys = await setting(tx, 'attendance.device_status_keys');
  const autoApprove = await setting(tx, 'attendance.auto_approve_device');
  const people = await rows<{ id: string; pin: string }>(tx, sql`SELECT id, device_pin AS pin FROM employees WHERE device_pin IS NOT NULL`);
  const byPin = new Map(people.map((p) => [p.pin, p.id]));

  const added: { employeeId: string | null; at: Date }[] = [];
  for (const p of body.punches) {
    const [date, time] = p.at.split(' ') as [string, string];
    const at = new Date(zonedEpoch(date, time, zone));
    const employeeId = byPin.get(p.pin) ?? null;
    // A terminal with a wrong clock must not lose punches: keep them, but a person has to approve them.
    const clockSuspect = at.getTime() > now.getTime() + 86_400_000;
    const done = await rows(tx, sql`INSERT INTO attendance_punches (id, employee_id, device_pin, punched_at, direction, source, device_id, entered_at, approval_status, raw)
      VALUES (${newId()}::uuid, ${employeeId}::uuid, ${p.pin}, ${at.toISOString()}::timestamptz, ${punchDirection(p.status, useKeys)}, 'device', ${device.id}::uuid,
        ${now.toISOString()}::timestamptz, ${autoApprove && !clockSuspect ? 'auto_approved' : 'pending'},
        ${jsonb({ batchId: body.batchId, status: p.status ?? null, verify: p.verify ?? null, workCode: p.workCode ?? null, ...(clockSuspect ? { clockSuspect } : {}) })})
      ON CONFLICT (device_id, device_pin, punched_at) WHERE source = 'device' DO NOTHING RETURNING id`);
    if (done.length) added.push({ employeeId, at });
  }
  await tx.execute(sql`UPDATE attendance_devices SET last_seen_at = ${now.toISOString()}::timestamptz WHERE id = ${device.id}::uuid`);
  const result = { received: body.punches.length, inserted: added.length, duplicates: body.punches.length - added.length, unmatched: added.filter((a) => !a.employeeId).length };
  if (added.length) {
    await audit(tx, ctx, 'attendance.punch.ingest', 'attendance_device', device.id, { after: { batchId: body.batchId, ...result } });
    // Recomputing flags duplicate and missing punches on the affected days.
    await recomputeTouched(tx, added, now);
  }
  return result;
}

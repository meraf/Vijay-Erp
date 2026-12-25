import { getSetting } from '@/modules/settings/server';
import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { clean } from '@/modules/batches/server/util';
import { PASS_NO, PERMISSION, WeighbridgeError, type Flag, type Slot } from '../lib/constants';
import { resolveFlags, unresolvedBlocking } from '../lib/flags';
import { plateKey } from '../lib/match';
import { netWeight } from '../lib/net-weight';
import { overrideSchema, passSchema, verifySchema, type PassValues, type VerifyValues } from '../lib/schema';
import { checkRequiredSlots, type SlotState } from '../lib/slots';
import { checkPass, isFinal } from '../lib/status';
import { addEvent, iso, loadPasses, loadPurposes, lockTransaction, need, PASS_COLS, type Ctx, type PassRow, type TransactionRow } from './common';
import { storeReport } from './report-hook';
import { refreshFlags } from './flags';
import { loadWeighbridgeSettings } from './settings';
import { ensureVehicle } from './vehicles';

const invalid = (issues: { path: PropertyKey[] }[]) => new WeighbridgeError('invalid_input', { issues: issues.map((i) => i.path.join('.')) });
const plateOf = (raw: string | null | undefined) => (raw?.trim() ? plateKey(raw) || null : null);

export interface PassResult { pass: PassRow; transaction: TransactionRow; flags: Flag[]; blocking: Flag[]; replayed: boolean }

const passById = (tx: Executor, id: string) => one<PassRow>(tx, sql`SELECT ${PASS_COLS} FROM weighbridge_passes p WHERE p.id = ${id}::uuid`);

async function mustExist(tx: Executor, table: 'evidence_images' | 'ocr_readings', id: string, code: string) {
  const found = await one<{ id: string; slot?: string | null }>(tx, table === 'evidence_images'
    ? sql`SELECT id, slot FROM evidence_images WHERE id = ${id}::uuid`
    : sql`SELECT id FROM ocr_readings WHERE id = ${id}::uuid`);
  if (!found) throw new WeighbridgeError(code, { id }, 404);
  return found;
}

/** Writes the operator's decisions on OCR readings (Chapter 10 table, append-only). System actors without a user write none. */
async function writeConfirmations(tx: Executor, confirmations: PassValues['confirmations'], actor: Ctx['actor'], now: Date): Promise<number> {
  if (!actor.userId) return 0;
  for (const c of confirmations) {
    await mustExist(tx, 'ocr_readings', c.readingId, 'reading_not_found');
    const rejected = c.status === 'rejected';
    const value = clean(c.confirmedValue);
    if (rejected === !!value) throw new WeighbridgeError('invalid_input', { issues: ['confirmations.confirmedValue'] });
    await tx.execute(sql`
      INSERT INTO ocr_confirmations (id, reading_id, confirmed_value, status, original_value, reason, user_id, at)
      VALUES (${newId()}::uuid, ${c.readingId}::uuid, ${value}, ${c.status}, ${clean(c.originalValue)}, ${clean(c.reason)}, ${actor.userId}::uuid, ${iso(now)}::timestamptz)`);
  }
  return confirmations.length;
}

/** The weight a pass may carry: manual weights need the permission, the setting and a reason; OCR weights need their reading. */
function checkWeightSource(source: PassValues['weightSource'], manualReason: string | null, scaleReadingId: string | null | undefined, actor: Ctx['actor'], allowManual: boolean) {
  if (source === 'manual') {
    need(actor, PERMISSION.manualWeight);
    if (!allowManual) throw new WeighbridgeError('manual_weight_not_allowed', {}, 403);
    if (!manualReason || manualReason.length < 3) throw new WeighbridgeError('reason_required');
  } else if (!scaleReadingId) {
    throw new WeighbridgeError('reading_required');
  }
}

/** Keeps the vehicle and the confirmed plates of the visit in step with the arrival pass. Refuses a vehicle that is already on site. */
async function applyArrivalPlates(tx: Executor, t: TransactionRow, front: string | null, rear: string | null, now: Date) {
  const primary = front ?? rear;
  if (!primary) throw new WeighbridgeError('plate_required');
  const vehicle = await ensureVehicle(tx, primary, now);
  const busy = await one<{ reportNo: string }>(tx, sql`
    SELECT report_no AS "reportNo" FROM weighbridge_transactions WHERE vehicle_id = ${vehicle.id}::uuid AND status = 'arrival_done' AND id <> ${t.id}::uuid`);
  if (busy) throw new WeighbridgeError('vehicle_already_on_site', { plate: vehicle.plateDisplay, reportNo: busy.reportNo }, 409);
  await tx.execute(sql`UPDATE weighbridge_transactions SET vehicle_id = ${vehicle.id}::uuid, plate_front_confirmed = ${front}, plate_rear_confirmed = ${rear} WHERE id = ${t.id}::uuid`);
}

/** Gross, tare and net as soon as both weights exist (the close works them out again from the stored passes). */
async function writeProvisionalNet(tx: Executor, t: TransactionRow, passes: PassRow[]) {
  const arrival = passes.find((p) => p.kind === 'arrival');
  const departure = passes.find((p) => p.kind === 'departure');
  if (!arrival || !departure) return;
  const { grossKg, tareKg, netKg } = netWeight(t.type, { arrivalKg: arrival.weightKg, departureKg: departure.weightKg });
  await tx.execute(sql`UPDATE weighbridge_transactions SET gross_kg = ${grossKg}::numeric, tare_kg = ${tareKg}::numeric, net_kg = ${netKg}::numeric WHERE id = ${t.id}::uuid`);
}

/**
 * Saves one weighing. Arrival is allowed on an open visit, departure on a visit that has arrived, never the other way round.
 * Pictures that could not be taken are saved with a reason, so a broken camera never stops the queue.
 * The same pass id again returns the pass already saved (offline replays).
 */
export async function recordPass(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<PassResult> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = passSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const v = parsed.data;
  const now = ctx.now ?? new Date();
  const t = await lockTransaction(tx, v.transactionId);
  const settings = await loadWeighbridgeSettings(tx);

  if (v.id) {
    const seen = await passById(tx, v.id);
    if (seen) {
      if (seen.transactionId !== t.id) throw new WeighbridgeError('pass_exists', {}, 409);
      const flags = seen.flags;
      return { pass: seen, transaction: t, flags, blocking: unresolvedBlocking(flags), replayed: true };
    }
  }
  const check = checkPass(t.status, v.kind);
  if (!check.ok) throw new WeighbridgeError(check.code, { status: t.status }, 409);

  const manualReason = clean(v.manualReason);
  checkWeightSource(v.weightSource, manualReason, v.scaleReadingId, ctx.actor, settings.allowManualWeight);
  if (v.scaleReadingId) await mustExist(tx, 'ocr_readings', v.scaleReadingId, 'reading_not_found');
  const front = plateOf(v.plateFront);
  const rear = plateOf(v.plateRear);
  if (v.kind === 'arrival' && !front && !rear) throw new WeighbridgeError('plate_required');

  const slots = new Set<string>();
  for (const image of v.images) {
    if (slots.has(image.slot)) throw new WeighbridgeError('duplicate_slot', { slot: image.slot });
    slots.add(image.slot);
    if (image.evidenceId) {
      const evidence = await mustExist(tx, 'evidence_images', image.evidenceId, 'evidence_not_found');
      if (evidence.slot && evidence.slot !== image.slot) throw new WeighbridgeError('image_slot_mismatch', { slot: image.slot, evidenceSlot: evidence.slot });
    }
    for (const reading of [image.plateReadingId, image.weightReadingId, image.textReadingId]) if (reading) await mustExist(tx, 'ocr_readings', reading, 'reading_not_found');
  }
  if (v.verified) {
    const checks = [[v.scaleReadingId, 'ocr.weight_confidence'], ...v.images.map((i) => [i.plateReadingId, 'ocr.plate_confidence'])] as const;
    for (const [readingId, key] of checks) {
      if (!readingId) continue;
      const min = await getSetting<number>(tx, key!);
      const open = await one(tx, sql`SELECT 1 AS x FROM ocr_readings r WHERE r.id = ${readingId}::uuid AND r.confidence < ${min}
        AND NOT EXISTS (SELECT 1 FROM ocr_confirmations c WHERE c.reading_id = r.id)`);
      if (open) throw new WeighbridgeError('reading_unconfirmed', {}, 409);
    }
  }
  const purposes = await loadPurposes(tx, t.stationId);
  const states: SlotState[] = v.images.map((i) => ({ slot: i.slot as Slot, hasImage: !!i.evidenceId, missingReason: i.missingReason ?? null }));
  const { unaccounted } = checkRequiredSlots(states, settings, purposes);
  if (unaccounted.length > 0) throw new WeighbridgeError('missing_image_reason', { slots: unaccounted.join(',') });

  if (v.kind === 'arrival') await applyArrivalPlates(tx, t, front, rear, now);

  const id = v.id ?? newId();
  const capturedAt = v.capturedAt ? new Date(v.capturedAt) : now;
  await tx.execute(sql`
    INSERT INTO weighbridge_passes (id, transaction_id, pass_no, kind, weight_kg, weight_source, manual_reason, scale_reading_id, captured_at, operator_id, plate_front, plate_rear,
      verification_status, verified_by, verified_at, flags)
    VALUES (${id}::uuid, ${t.id}::uuid, ${PASS_NO[v.kind]}, ${v.kind}, ${v.weightKg}::numeric, ${v.weightSource}, ${manualReason}, ${v.scaleReadingId ?? null}::uuid, ${iso(capturedAt)}::timestamptz,
      ${ctx.actor.userId}::uuid, ${front}, ${rear}, ${v.verified ? 'verified' : 'pending'}, ${v.verified ? ctx.actor.userId : null}::uuid, ${v.verified ? iso(now) : null}::timestamptz, '[]'::jsonb)`);
  for (const image of v.images) {
    await tx.execute(sql`
      INSERT INTO weighbridge_pass_images (pass_id, slot, evidence_id, plate_reading_id, weight_reading_id, text_reading_id, missing_reason)
      VALUES (${id}::uuid, ${image.slot}, ${image.evidenceId ?? null}::uuid, ${image.plateReadingId ?? null}::uuid, ${image.weightReadingId ?? null}::uuid, ${image.textReadingId ?? null}::uuid,
        ${image.evidenceId ? null : image.missingReason})`);
  }
  await writeConfirmations(tx, v.confirmations, ctx.actor, now);
  await tx.execute(sql`UPDATE weighbridge_transactions SET status = ${check.next} WHERE id = ${t.id}::uuid`);

  const after = await lockTransaction(tx, t.id);
  const passes = await refreshFlags(tx, after, settings);
  await writeProvisionalNet(tx, after, passes);
  const pass = passes.find((p) => p.id === id)!;
  const missing = v.images.filter((i) => !i.evidenceId).map((i) => i.slot);
  await addEvent(tx, t.id, v.kind === 'arrival' ? 'arrival_recorded' : 'departure_recorded', ctx.actor, now, {
    passId: id, weightKg: v.weightKg, weightSource: v.weightSource, plateFront: front, plateRear: rear, flags: pass.flags.map((f) => f.code), missingSlots: missing, verified: v.verified,
  });
  await ports.writeAudit(tx, {
    action: `weighbridge.pass.${v.kind}`, entityType: 'weighbridge_transaction', entityId: t.id,
    summary: { reportNo: t.reportNo, passId: id, weightKg: v.weightKg, weightSource: v.weightSource, flags: pass.flags.map((f) => f.code) }, reason: manualReason, actor: ctx.actor, at: now,
  });
  if (v.kind === 'arrival' && unresolvedBlocking(pass.flags).length === 0) await storeReport(tx, t.id, 'arrival_slip', ctx.actor.userId);
  return { pass, transaction: await lockTransaction(tx, t.id), flags: pass.flags, blocking: unresolvedBlocking(pass.flags), replayed: false };
}

/**
 * The operator confirms what the screen shows, or corrects it: weight (OCR corrected or typed by hand) and plates.
 * Changing a value drops any override that was given for the old value; the flags are worked out again.
 */
export async function verifyPass(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<PassResult> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = verifySchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const v: VerifyValues = parsed.data;
  const now = ctx.now ?? new Date();
  const found = await passById(tx, v.passId);
  if (!found) throw new WeighbridgeError('pass_not_found', {}, 404);
  const t = await lockTransaction(tx, found.transactionId);
  if (isFinal(t.status)) throw new WeighbridgeError('transaction_final', { status: t.status }, 409);
  const pass = (await passById(tx, v.passId))!;
  const settings = await loadWeighbridgeSettings(tx);

  const weightKg = v.weightKg ?? pass.weightKg;
  const changed = Number(weightKg) !== Number(pass.weightKg);
  const source = v.weightSource ?? (changed ? (pass.weightSource === 'manual' ? 'manual' : 'ocr_corrected') : pass.weightSource);
  const scaleReadingId = v.scaleReadingId ?? pass.scaleReadingId;
  const manualReason = source === 'manual' ? clean(v.manualReason) ?? pass.manualReason : null;
  if (changed || source !== pass.weightSource) checkWeightSource(source, manualReason, scaleReadingId, ctx.actor, settings.allowManualWeight);
  const front = v.plateFront === undefined ? pass.plateFront : plateOf(v.plateFront);
  const rear = v.plateRear === undefined ? pass.plateRear : plateOf(v.plateRear);
  if (pass.kind === 'arrival') {
    if (!front && !rear) throw new WeighbridgeError('plate_required');
    if (front !== pass.plateFront || rear !== pass.plateRear) await applyArrivalPlates(tx, t, front, rear, now);
  }
  await writeConfirmations(tx, v.confirmations, ctx.actor, now);
  await tx.execute(sql`
    UPDATE weighbridge_passes SET weight_kg = ${weightKg}::numeric, weight_source = ${source}, manual_reason = ${manualReason}, scale_reading_id = ${scaleReadingId ?? null}::uuid,
      plate_front = ${front}, plate_rear = ${rear}, verification_status = 'verified', verified_by = ${ctx.actor.userId}::uuid, verified_at = ${iso(now)}::timestamptz
    WHERE id = ${pass.id}::uuid`);

  const passes = await refreshFlags(tx, t, settings);
  await writeProvisionalNet(tx, t, passes);
  const updated = passes.find((p) => p.id === pass.id)!;
  await addEvent(tx, t.id, 'pass_verified', ctx.actor, now, { passId: pass.id, kind: pass.kind, weightKg, weightSource: source, plateFront: front, plateRear: rear });
  if (changed) await addEvent(tx, t.id, 'weight_corrected', ctx.actor, now, { passId: pass.id, kind: pass.kind, from: pass.weightKg, to: weightKg, source, reason: manualReason });
  await ports.writeAudit(tx, {
    action: 'weighbridge.pass.verify', entityType: 'weighbridge_transaction', entityId: t.id,
    before: { weightKg: pass.weightKg, weightSource: pass.weightSource, plateFront: pass.plateFront, plateRear: pass.plateRear },
    after: { weightKg, weightSource: source, plateFront: front, plateRear: rear }, summary: { reportNo: t.reportNo, passId: pass.id }, reason: manualReason, actor: ctx.actor, at: now,
  });
  if (pass.kind === 'arrival' && unresolvedBlocking(updated.flags).length === 0) await storeReport(tx, t.id, 'arrival_slip', ctx.actor.userId);
  return { pass: updated, transaction: await lockTransaction(tx, t.id), flags: updated.flags, blocking: unresolvedBlocking(updated.flags), replayed: false };
}

/**
 * Accepts blocking flags with a reason (supervisor permission). Only the findings as they are now are accepted;
 * a gross weight below the tare cannot be overridden: the weights must be corrected.
 */
export async function overrideFlags(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<{ transaction: TransactionRow; passes: PassRow[]; resolved: string[] }> {
  need(ctx.actor, PERMISSION.override);
  const parsed = overrideSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const v = parsed.data;
  const now = ctx.now ?? new Date();
  const t = await lockTransaction(tx, v.transactionId);
  if (isFinal(t.status)) throw new WeighbridgeError('transaction_final', { status: t.status }, 409);
  const settings = await loadWeighbridgeSettings(tx);
  const passes = await refreshFlags(tx, t, settings);
  const resolution = { byUserId: ctx.actor.userId, byLabel: ctx.actor.label, at: iso(now), reason: v.reason };
  const resolved = new Set<string>();
  const refused = new Set<string>();
  for (const pass of passes) {
    const result = resolveFlags(pass.flags, resolution, v.codes);
    result.refused.forEach((c) => refused.add(c));
    if (result.resolvedCodes.length === 0) continue;
    result.resolvedCodes.forEach((c) => resolved.add(c));
    await tx.execute(sql`
      UPDATE weighbridge_passes SET flags = ${JSON.stringify(result.flags)}::jsonb, verification_status = 'overridden', verified_by = ${ctx.actor.userId}::uuid, verified_at = ${iso(now)}::timestamptz
      WHERE id = ${pass.id}::uuid`);
  }
  if (resolved.size === 0) throw new WeighbridgeError(refused.size > 0 ? 'override_not_allowed' : 'nothing_to_override', { codes: [...refused].join(',') }, 409);
  await addEvent(tx, t.id, 'flag_overridden', ctx.actor, now, { codes: [...resolved], reason: v.reason });
  await ports.writeAudit(tx, { action: 'weighbridge.flags.override', entityType: 'weighbridge_transaction', entityId: t.id, summary: { reportNo: t.reportNo, codes: [...resolved] }, reason: v.reason, actor: ctx.actor, at: now });
  const after = await loadPasses(tx, t.id);
  const arrival = after.find((x) => x.kind === 'arrival');
  if (arrival && unresolvedBlocking(arrival.flags).length === 0) await storeReport(tx, t.id, 'arrival_slip', ctx.actor.userId);
  return { transaction: await lockTransaction(tx, t.id), passes: after, resolved: [...resolved] };
}


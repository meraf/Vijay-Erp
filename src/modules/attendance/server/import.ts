// CSV / Excel punch import. Rows are stored as punches of a virtual device, so importing a file twice adds nothing.
import ExcelJS from 'exceljs';
import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import { parseCsv } from '@/modules/masterdata/lib/csv';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { MAX_IMPORT_ROWS, parseImportTable, type ImportedPunch } from '../lib/import';
import { zonedEpoch } from '../lib/windows';
import { AttendanceError, audit, need, nowOf, plantZone, setting, toDate, type Ctx } from './common';
import { recomputeTouched } from './days';

const MAX_IMPORT_BYTES = 3_500_000;
const DEVICE_SERIAL = 'CSV-IMPORT';
/** `pinMap` links file PINs that no employee carries to an employee id. */
export interface ImportFile { bytes: Uint8Array; filename: string; pinMap?: Record<string, string> }

async function readTable({ bytes, filename }: ImportFile): Promise<string[][]> {
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new AttendanceError('import_too_large', {}, 413);
  if (!/\.xlsx$/i.test(filename)) return parseCsv(new TextDecoder().decode(bytes)).rows;
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(bytes.slice().buffer as never);
  } catch {
    throw new AttendanceError('import_unreadable');
  }
  const table: string[][] = [];
  book.worksheets[0]?.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const v = cell.value;
      // Excel dates carry wall-clock time in their UTC fields; a time-only cell falls in 1899.
      cells[col - 1] = v instanceof Date
        ? (v.getUTCFullYear() < 1901 ? v.toISOString().slice(11, 19) : v.toISOString().slice(0, 19).replace('T', ' '))
        : cell.text;
    });
    table.push(Array.from(cells, (c) => c ?? ''));
  });
  return table;
}

async function analyse(tx: Executor, file: ImportFile) {
  const parsed = parseImportTable(await readTable(file));
  if (!parsed) throw new AttendanceError('import_columns');
  if (parsed.punches.length + parsed.errors.length > MAX_IMPORT_ROWS) throw new AttendanceError('import_too_many_rows', { max: MAX_IMPORT_ROWS });
  const zone = await plantZone(tx);
  const people = await rows<{ id: string; pin: string | null }>(tx, sql`SELECT id, device_pin AS pin FROM employees`);
  const byPin = new Map(people.filter((p) => p.pin).map((p) => [p.pin!, p.id]));
  const ids = new Set(people.map((p) => p.id));
  for (const [pin, id] of Object.entries(file.pinMap ?? {})) {
    if (!ids.has(id)) throw new AttendanceError('employee_not_found', {}, 404);
    byPin.set(pin, id);
  }
  const device = await one<{ id: string }>(tx, sql`SELECT id FROM attendance_devices WHERE serial = ${DEVICE_SERIAL}`);
  const known = new Set(!device || !parsed.punches.length ? [] : (await rows<{ pin: string; at: string }>(tx, sql`
    SELECT device_pin AS pin, punched_at AS at FROM attendance_punches WHERE source = 'device' AND device_id = ${device.id}::uuid`))
    .map((r) => `${r.pin}|${toDate(r.at).getTime()}`));
  const limit = Date.now() + 86_400_000;
  const errors: { line: number; code: string }[] = [...parsed.errors];
  const ready: (ImportedPunch & { at: number; employeeId: string | null })[] = [];
  let duplicates = 0;
  for (const p of parsed.punches) {
    const at = zonedEpoch(p.date, p.time, zone);
    const key = `${p.pin}|${at}`;
    if (at > limit) errors.push({ line: p.line, code: 'punch_in_future' });
    else if (known.has(key)) duplicates++;
    else { known.add(key); ready.push({ ...p, at, employeeId: byPin.get(p.pin) ?? null }); }
  }
  return { ready, errors: errors.sort((a, b) => a.line - b.line), duplicates };
}

const summary = (a: Awaited<ReturnType<typeof analyse>>) => ({
  ready: a.ready.length, unmatched: a.ready.filter((p) => !p.employeeId).length, duplicates: a.duplicates,
  unknownPins: [...new Set(a.ready.filter((p) => !p.employeeId).map((p) => p.pin))].sort(), errors: a.errors.slice(0, 100), errorCount: a.errors.length,
});

export async function previewImport(tx: Executor, file: ImportFile, ctx: Ctx) {
  need(ctx.actor, 'attendance.import');
  const a = await analyse(tx, file);
  return { ...summary(a), sample: a.ready.slice(0, 20) };
}

/** Good rows are stored; rows with errors are skipped and reported. Unknown PINs land in the unmatched inbox. */
export async function commitImport(tx: Executor, file: ImportFile, ctx: Ctx) {
  need(ctx.actor, 'attendance.import');
  const now = nowOf(ctx);
  const hash = await sha256Hex(newId());
  await tx.execute(sql`INSERT INTO attendance_devices (id, serial, name, kind, token_hash, active)
    VALUES (${newId()}::uuid, ${DEVICE_SERIAL}, 'CSV / Excel', 'other', ${hash}, false) ON CONFLICT (serial) DO NOTHING`);
  const device = (await one<{ id: string }>(tx, sql`SELECT id FROM attendance_devices WHERE serial = ${DEVICE_SERIAL}`))!;
  const a = await analyse(tx, file);
  const status = (await setting(tx, 'attendance.auto_approve_device')) ? 'auto_approved' : 'pending';
  let inserted = 0;
  for (const p of a.ready) {
    const done = await rows(tx, sql`INSERT INTO attendance_punches (id, employee_id, device_pin, punched_at, direction, source, device_id, entered_by, entered_at, approval_status, raw)
      VALUES (${newId()}::uuid, ${p.employeeId}::uuid, ${p.pin}, ${new Date(p.at).toISOString()}::timestamptz, ${p.direction}, 'device', ${device.id}::uuid,
        ${ctx.actor.userId}::uuid, ${now.toISOString()}::timestamptz, ${status}, ${jsonb({ file: file.filename.slice(-120), line: p.line })})
      ON CONFLICT (device_id, device_pin, punched_at) WHERE source = 'device' DO NOTHING RETURNING id`);
    inserted += done.length;
  }
  const result = { ...summary(a), inserted };
  await audit(tx, ctx, 'attendance.punch.import', 'attendance_device', device.id, { after: { file: file.filename, inserted, unmatched: result.unmatched, errors: result.errorCount } });
  await recomputeTouched(tx, a.ready.map((p) => ({ employeeId: p.employeeId, at: new Date(p.at) })), now);
  return result;
}

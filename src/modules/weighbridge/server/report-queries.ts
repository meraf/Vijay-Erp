import { db } from '@/db/client';
import type { ReportContext, ReportRow } from '@/lib/registry-types';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { pdfT, type Params } from '@/modules/print/pdf/translate';
import type { Flag } from '../lib/constants';
import { percent, tonnes, type ExceptionKind, type Period } from '../lib/report-logic';
import { CORRECTED_PASS, transactionWhere, type TransactionFilters } from './transactions';

const shared = () => db as unknown as Executor;
const CHUNK = 200;
const list = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
const group = <T extends { visit: string }>(found: T[]) => {
  const out = new Map<string, T[]>();
  for (const row of found) out.set(row.visit, [...(out.get(row.visit) ?? []), row]);
  return out;
};
const word = (ctx: ReportContext, key: string, params?: Params) => pdfT(ctx.locale, `weighbridge.${key}`, params);
const name = (ctx: ReportContext, names: Names) => localizedName({ names }, ctx.locale);
const lines = (parts: string[]) => parts.join('; ');

interface Visit {
  id: string; reportNo: string; type: 'buy' | 'sell'; status: string; openedAt: string; closedAt: string | null; cancelledAt: string | null; cancelReason: string | null;
  partyCode: string; partyNames: Names; itemCode: string; itemNames: Names; plateFront: string | null; plateRear: string | null; vehicleType: string | null;
  driver: string | null; driverPhone: string | null; reference: string | null; notes: string | null; station: string | null; openedBy: string | null; closedBy: string | null;
  cancelledBy: string | null; grossKg: string | null; tareKg: string | null; netKg: string | null;
}
interface Pass {
  visit: string; id: string; passNo: number; kind: 'arrival' | 'departure'; capturedAt: string; weightKg: string; weightSource: string; manualReason: string | null;
  ocrValue: string | null; confidence: string | null; verification: string; operator: string | null; verifiedBy: string | null;
  plateFront: string | null; plateRear: string | null; flags: Flag[]; corrected: boolean;
}
interface Picture { visit: string; kind: 'arrival' | 'departure'; slot: string; sha256: string | null; missingReason: string | null }
interface Correction { visit: string; kind: 'arrival' | 'departure'; reading: string; original: string | null; confirmed: string | null; reason: string | null; by: string; at: string }

/** Visits matching the filters, oldest first, a page at a time. */
async function* visits(tx: Executor, filters: TransactionFilters, ctx: ReportContext, day: 'opened_at' | 'closed_at'): AsyncGenerator<Visit[]> {
  const where = transactionWhere(filters, ctx.timeZone, day);
  const order = sql.raw(`t.${day}, t.report_no`);
  for (let offset = 0; ; offset += CHUNK) {
    const found = await rows<Visit>(tx, sql`
      SELECT t.id, t.report_no AS "reportNo", t.type, t.status, t.opened_at AS "openedAt", t.closed_at AS "closedAt", t.cancelled_at AS "cancelledAt", t.cancel_reason AS "cancelReason",
        p.code::text AS "partyCode", p.names AS "partyNames", i.code::text AS "itemCode", i.names AS "itemNames",
        t.plate_front_confirmed AS "plateFront", t.plate_rear_confirmed AS "plateRear", v.vehicle_type AS "vehicleType",
        t.driver_name AS driver, t.driver_phone AS "driverPhone", t.reference_no AS reference, t.notes, s.name AS station, ou.full_name AS "openedBy", cu.full_name AS "closedBy",
        (SELECT e.actor_label FROM weighbridge_events e WHERE e.transaction_id = t.id AND e.kind = 'cancelled' ORDER BY e.at DESC LIMIT 1) AS "cancelledBy",
        t.gross_kg::text AS "grossKg", t.tare_kg::text AS "tareKg", t.net_kg::text AS "netKg"
      FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id JOIN items i ON i.id = t.item_id
        LEFT JOIN vehicles v ON v.id = t.vehicle_id LEFT JOIN stations s ON s.id = t.station_id
        LEFT JOIN users ou ON ou.id = t.opened_by LEFT JOIN users cu ON cu.id = t.closed_by
      WHERE ${where} ORDER BY ${order} LIMIT ${CHUNK} OFFSET ${offset}`);
    if (found.length) yield found;
    if (found.length < CHUNK) return;
  }
}

const passesOf = async (tx: Executor, ids: string[]) => group(await rows<Pass>(tx, sql`
  SELECT cp.transaction_id AS visit, cp.id, cp.pass_no::int AS "passNo", cp.kind, cp.captured_at AS "capturedAt", cp.weight_kg::text AS "weightKg", cp.weight_source AS "weightSource",
    cp.manual_reason AS "manualReason", r.normalized_value AS "ocrValue", r.confidence::text AS confidence, cp.verification_status AS verification,
    o.full_name AS operator, vu.full_name AS "verifiedBy", cp.plate_front AS "plateFront", cp.plate_rear AS "plateRear", cp.flags, ${CORRECTED_PASS} AS corrected
  FROM weighbridge_passes cp LEFT JOIN ocr_readings r ON r.id = cp.scale_reading_id LEFT JOIN users o ON o.id = cp.operator_id LEFT JOIN users vu ON vu.id = cp.verified_by
  WHERE cp.transaction_id IN (${list(ids)}) ORDER BY cp.pass_no`));

const picturesOf = async (tx: Executor, ids: string[]) => group(await rows<Picture>(tx, sql`
  SELECT cp.transaction_id AS visit, cp.kind, i.slot, e.sha256, i.missing_reason AS "missingReason"
  FROM weighbridge_pass_images i JOIN weighbridge_passes cp ON cp.id = i.pass_id LEFT JOIN evidence_images e ON e.id = i.evidence_id
  WHERE cp.transaction_id IN (${list(ids)}) ORDER BY cp.pass_no, array_position(ARRAY['front','rear','middle','fourth'], i.slot)`));

/** Readings a person changed. Weight changes also raise a flag, so callers may leave those out. */
const correctionsOf = async (tx: Executor, ids: string[]) => group(await rows<Correction>(tx, sql`
  SELECT DISTINCT cp.transaction_id AS visit, cp.kind, r.kind AS reading, c.original_value AS original, c.confirmed_value AS confirmed, c.reason, u.full_name AS by, c.at
  FROM weighbridge_passes cp
  JOIN LATERAL (SELECT cp.scale_reading_id AS rid UNION SELECT unnest(ARRAY[i.plate_reading_id, i.weight_reading_id, i.text_reading_id]) FROM weighbridge_pass_images i WHERE i.pass_id = cp.id) rr ON rr.rid IS NOT NULL
  JOIN ocr_confirmations c ON c.reading_id = rr.rid AND c.status = 'overridden'
  JOIN ocr_readings r ON r.id = c.reading_id JOIN users u ON u.id = c.user_id
  WHERE cp.transaction_id IN (${list(ids)}) ORDER BY c.at`));

const flagText = (ctx: ReportContext, f: Flag) =>
  word(ctx, `flags.${f.code}`, f.code === 'missing_image' ? { slots: (f.params.slots ?? '').split(',').map((s) => word(ctx, `slot.${s}`)).join(', ') } : f.params);

/** Every stored field of every visit: the archive's Excel and CSV export. */
export async function* recordRows(filters: TransactionFilters, ctx: ReportContext, tx: Executor = shared()): AsyncGenerator<ReportRow> {
  for await (const chunk of visits(tx, filters, ctx, 'opened_at')) {
    const ids = chunk.map((v) => v.id);
    const passes = await passesOf(tx, ids);
    const pictures = await picturesOf(tx, ids);
    const corrections = await correctionsOf(tx, ids);
    const stock = group(await rows<{ visit: string; number: string; qty: string }>(tx, sql`SELECT l.transaction_id AS visit, m.number, l.qty_base::text AS qty
      FROM weighbridge_stock_links l JOIN stock_movements m ON m.id = l.movement_id WHERE l.transaction_id IN (${list(ids)}) ORDER BY m.number`));
    const batches = group(await rows<{ visit: string; batchNo: string | null; kg: string }>(tx, sql`SELECT a.transaction_id AS visit, b.batch_no AS "batchNo", a.weight_kg::text AS kg
      FROM weighbridge_allocations a LEFT JOIN production_batches b ON b.id = a.batch_id WHERE a.transaction_id IN (${list(ids)}) ORDER BY a.created_at, a.id`));
    const prints = await rows<{ visit: string; n: string }>(tx, sql`SELECT entity_id AS visit, count(*)::text AS n FROM audit_log
      WHERE action = 'print.document' AND entity_type = 'weighbridge_transaction' AND entity_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) GROUP BY entity_id`);

    for (const v of chunk) {
      const own = passes.get(v.id) ?? [];
      const images = pictures.get(v.id) ?? [];
      const weighing = (kind: Pass['kind']) => {
        const p = own.find((x) => x.kind === kind);
        return {
          [`${kind}At`]: p?.capturedAt ?? null, [`${kind}Kg`]: p?.weightKg ?? null, [`${kind}Source`]: p ? word(ctx, `source.${p.weightSource}`) : null,
          [`${kind}Reading`]: p?.ocrValue ?? null, [`${kind}Confidence`]: p?.confidence ?? null, [`${kind}Check`]: p ? word(ctx, `verification.${p.verification}`) : null,
          [`${kind}Operator`]: p?.operator ?? null, [`${kind}VerifiedBy`]: p?.verifiedBy ?? null, [`${kind}PlateFront`]: p?.plateFront ?? null,
          [`${kind}PlateRear`]: p?.plateRear ?? null, [`${kind}ManualReason`]: p?.manualReason ?? null,
        };
      };
      const flags = own.flatMap((p) => p.flags);
      const slot = (i: Picture) => `${word(ctx, `kind.${i.kind}`)} / ${word(ctx, `slot.${i.slot}`)}`;
      yield {
        reportNo: v.reportNo, status: word(ctx, `status.${v.status}`), type: word(ctx, `type.${v.type}`), openedAt: v.openedAt, closedAt: v.closedAt,
        partyCode: v.partyCode, party: name(ctx, v.partyNames), itemCode: v.itemCode, item: name(ctx, v.itemNames),
        plateFront: v.plateFront, plateRear: v.plateRear, vehicleType: v.vehicleType ? pdfT(ctx.locale, `vehicles.types.${v.vehicleType}`) : null,
        driver: v.driver, driverPhone: v.driverPhone, reference: v.reference, notes: v.notes, station: v.station, openedBy: v.openedBy, closedBy: v.closedBy,
        ...weighing('arrival'), ...weighing('departure'),
        gross: v.grossKg, tare: v.tareKg, net: v.netKg,
        flags: lines(flags.map((f) => flagText(ctx, f))),
        accepted: lines(flags.filter((f) => f.resolved).map((f) => `${flagText(ctx, f)} (${f.resolved!.byLabel}: ${f.resolved!.reason})`)),
        corrections: lines((corrections.get(v.id) ?? []).map((c) => `${word(ctx, `kind.${c.kind}`)}: ${c.original ?? '-'} → ${c.confirmed ?? '-'} (${c.by}${c.reason ? `: ${c.reason}` : ''})`)),
        missingPictures: lines(images.filter((i) => !i.sha256).map((i) => `${slot(i)}: ${i.missingReason ?? '-'}`)),
        pictureHashes: lines(images.filter((i) => i.sha256).map((i) => `${slot(i)}: ${i.sha256}`)),
        batches: lines((batches.get(v.id) ?? []).map((a) => `${a.batchNo ?? '-'}: ${a.kg}`)),
        stock: lines((stock.get(v.id) ?? []).map((s) => `${s.number}: ${s.qty}`)),
        cancelledAt: v.cancelledAt, cancelledBy: v.cancelledBy, cancelReason: v.cancelReason,
        issued: Number(prints.find((p) => p.visit === v.id)?.n ?? 0), id: v.id,
      };
    }
  }
}

const periodOf = (period: Period, timeZone: string) => sql`to_char(t.closed_at AT TIME ZONE ${timeZone}, ${period === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'})`;

/** Closed visits by plant day or month of closing, party and material. */
export async function* summaryRows(filters: TransactionFilters, period: Period, ctx: ReportContext, tx: Executor = shared()): AsyncGenerator<ReportRow> {
  const found = await rows<{ period: string; partyNames: Names; itemNames: Names; vehicles: string; boughtKg: string | null; soldKg: string | null }>(tx, sql`
    SELECT ${periodOf(period, ctx.timeZone)} AS period, p.names AS "partyNames", i.names AS "itemNames", count(*)::text AS vehicles,
      sum(t.net_kg) FILTER (WHERE t.type = 'buy')::text AS "boughtKg", sum(t.net_kg) FILTER (WHERE t.type = 'sell')::text AS "soldKg"
    FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id JOIN items i ON i.id = t.item_id
    WHERE ${transactionWhere({ ...filters, status: 'closed' }, ctx.timeZone, 'closed_at')}
    GROUP BY 1, p.id, i.id ORDER BY 1, i.code, p.code`);
  for (const r of found) {
    yield { period: r.period, item: name(ctx, r.itemNames), party: name(ctx, r.partyNames), vehicles: Number(r.vehicles), bought: tonnes(r.boughtKg), sold: tonnes(r.soldKg) };
  }
}

/** How often the cameras and the plate and weight reading needed a person, by plant day or month of closing. */
export async function* rateRows(filters: TransactionFilters, period: Period, ctx: ReportContext, tx: Executor = shared()): AsyncGenerator<ReportRow> {
  const found = await rows<{ period: string; vehicles: number; weighings: number; read: number; corrected: number; manual: number; pictures: number; missing: number }>(tx, sql`
    WITH v AS (
      SELECT t.id, ${periodOf(period, ctx.timeZone)} AS period FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id
      WHERE ${transactionWhere({ ...filters, status: 'closed' }, ctx.timeZone, 'closed_at')}
    ), w AS (
      SELECT v.period, cp.id, cp.weight_source,
        (cp.scale_reading_id IS NOT NULL OR EXISTS (SELECT 1 FROM weighbridge_pass_images x WHERE x.pass_id = cp.id AND x.plate_reading_id IS NOT NULL)) AS read,
        ${CORRECTED_PASS} AS corrected
      FROM v JOIN weighbridge_passes cp ON cp.transaction_id = v.id
    ), pic AS (
      SELECT w.period, count(*)::int AS pictures, count(*) FILTER (WHERE i.evidence_id IS NULL)::int AS missing
      FROM w JOIN weighbridge_pass_images i ON i.pass_id = w.id GROUP BY w.period
    )
    SELECT c.period, c.vehicles, x.weighings, x.read, x.corrected, x.manual, COALESCE(pic.pictures, 0) AS pictures, COALESCE(pic.missing, 0) AS missing
    FROM (SELECT period, count(*)::int AS vehicles FROM v GROUP BY period) c
    JOIN (SELECT period, count(*)::int AS weighings, count(*) FILTER (WHERE read)::int AS read, count(*) FILTER (WHERE read AND corrected)::int AS corrected,
      count(*) FILTER (WHERE weight_source = 'manual')::int AS manual FROM w GROUP BY period) x ON x.period = c.period
    LEFT JOIN pic ON pic.period = c.period ORDER BY c.period`);
  for (const r of found) {
    yield { ...r, correctedRate: percent(r.corrected, r.read), manualRate: percent(r.manual, r.weighings), missingRate: percent(r.missing, r.pictures) };
  }
}

/** One party's closed weighments, oldest first. */
export async function* statementRows(filters: TransactionFilters, ctx: ReportContext, tx: Executor = shared()): AsyncGenerator<ReportRow> {
  if (!filters.partyId) return;
  for await (const chunk of visits(tx, { ...filters, status: 'closed' }, ctx, 'closed_at')) {
    for (const v of chunk) {
      yield {
        closedAt: v.closedAt, reportNo: v.reportNo, party: name(ctx, v.partyNames), type: word(ctx, `type.${v.type}`), item: name(ctx, v.itemNames),
        plate: v.plateFront ?? v.plateRear, reference: v.reference, gross: v.grossKg, tare: v.tareKg,
        bought: v.type === 'buy' ? v.netKg : null, sold: v.type === 'sell' ? v.netKg : null,
      };
    }
  }
}

/** Everything that did not go the normal way: flags, camera failures, corrected readings and cancelled visits. */
export async function* exceptionRows(filters: TransactionFilters, only: ExceptionKind | undefined, ctx: ReportContext, tx: Executor = shared()): AsyncGenerator<ReportRow> {
  for await (const chunk of visits(tx, filters, ctx, 'opened_at')) {
    const ids = chunk.map((v) => v.id);
    const passes = await passesOf(tx, ids);
    const pictures = await picturesOf(tx, ids);
    const corrections = await correctionsOf(tx, ids);
    for (const v of chunk) {
      const own = passes.get(v.id) ?? [];
      const at = (kind: string) => own.find((p) => p.kind === kind)?.capturedAt ?? v.openedAt;
      const found: { kind: ExceptionKind; at: string; detail: string; by: string | null; reason: string | null; state: 'open' | 'accepted' | 'info' }[] = [];
      for (const p of own) {
        // A missing picture is listed once per camera below, with its reason.
        for (const f of p.flags.filter((x) => x.code !== 'missing_image')) {
          found.push({
            kind: f.code as ExceptionKind, at: p.capturedAt, detail: flagText(ctx, f), by: f.resolved?.byLabel ?? p.operator,
            reason: f.resolved?.reason ?? (f.code === 'manual_weight' ? p.manualReason : null), state: f.resolved ? 'accepted' : f.blocking ? 'open' : 'info',
          });
        }
      }
      for (const i of (pictures.get(v.id) ?? []).filter((x) => !x.sha256)) {
        found.push({ kind: 'camera_failure', at: at(i.kind), detail: `${word(ctx, `kind.${i.kind}`)} / ${word(ctx, `slot.${i.slot}`)}`, by: own.find((p) => p.kind === i.kind)?.operator ?? null, reason: i.missingReason, state: 'info' });
      }
      // Weight changes are already listed as the weight_corrected flag.
      for (const c of (corrections.get(v.id) ?? []).filter((x) => x.reading !== 'weight')) {
        found.push({ kind: 'reading_corrected', at: c.at, detail: `${c.original ?? '-'} → ${c.confirmed ?? '-'}`, by: c.by, reason: c.reason, state: 'info' });
      }
      if (v.status === 'cancelled') found.push({ kind: 'cancelled', at: v.cancelledAt ?? v.openedAt, detail: pdfT(ctx.locale, 'weighbridge.status.cancelled'), by: v.cancelledBy, reason: v.cancelReason, state: 'info' });

      for (const e of found) {
        if (only && e.kind !== only) continue;
        yield {
          at: e.at, reportNo: v.reportNo, type: word(ctx, `type.${v.type}`), party: name(ctx, v.partyNames), plate: v.plateFront ?? v.plateRear,
          exception: pdfT(ctx.locale, `wb_history.exception.${e.kind}`), detail: e.detail, state: pdfT(ctx.locale, `wb_history.state.${e.state}`), by: e.by, reason: e.reason,
        };
      }
    }
  }
}

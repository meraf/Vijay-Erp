import { localizedName } from '@/modules/masterdata/lib/names';
import type { Locale } from '@/modules/print/lib/types';
import type { ReportData } from '../server/detail';

export type ReportKind = 'full' | 'arrival_slip';

export function buildReportModel(d: ReportData, { locale, timeZone, kind }: { locale: Locale; timeZone: string; kind: ReportKind }) {
  const time = (v: Date | string | null) => (v ? new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(v)) : '-');
  const passes = d.passes.filter((p) => kind === 'full' || p.kind === 'arrival');
  const operator = (id: string | null) => d.events.find((e) => id && e.actorUserId === id)?.actorLabel ?? '-';
  const front = d.plateFrontConfirmed;
  const rear = d.plateRearConfirmed;
  return {
    kind,
    number: d.reportNo,
    type: d.type,
    plates: [front, rear].map((p) => p ?? '-').join(' / '),
    plateMatch: front && rear ? (front === rear ? 'matched' : 'mismatch') : null,
    party: localizedName(d.party, locale),
    item: localizedName(d.item, locale),
    allocations: d.allocations.map((a) => `${a.batchNo ?? '-'}: ${a.weightKg} kg`).join(', '),
    driver: d.driverName ?? '-',
    operator: [...new Set(passes.map((p) => operator(p.operatorId)))].join(', ') || '-',
    notes: d.notes ?? '-',
    weights: kind === 'full' ? { gross: d.grossKg ?? '-', tare: d.tareKg ?? '-', net: d.netKg ?? '-' } : null,
    stock: d.stockLinks.map((s) => `${s.number}: ${s.qtyBase} ${d.item.baseUnit}`).join(', '),
    events: d.events.length,
    corrections: passes.reduce((n, p) => n + p.confirmations.filter((c) => c.status === 'overridden').length, 0),
    passes: passes.map((p) => ({
      kind: p.kind,
      time: time(p.capturedAt),
      weight: p.weightKg,
      ocr: p.scaleReading?.normalizedValue ?? '-',
      confidence: p.scaleReading?.confidence ?? '-',
      status: p.weightSource === 'manual' ? 'manual' : p.weightSource === 'ocr_corrected' ? 'corrected' : 'confirmed',
      images: p.images.map((i) => ({ slot: i.slot, key: i.evidenceId ? i.storageKey : null, time: time(i.capturedAt), hash: i.sha256?.slice(0, 12) ?? '-', reason: i.missingReason ?? '-' })),
    })),
  };
}
export type ReportModel = ReturnType<typeof buildReportModel>;

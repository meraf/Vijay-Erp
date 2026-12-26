import { PdfDocument, PdfImageGrid, PdfKeyValueGrid, PdfPage, PdfQr, PdfSection, PdfSignatureBlock, PdfTable, PdfTitle, ScriptText, useT } from '@/modules/print/pdf';
import type { ReactNode } from 'react';
import { RenderProvider, useRender } from '@/modules/print/pdf/context';
import type { ReportModel } from './model';

/** Keyed by pass kind and slot; absent when there is no readable photo. */
export type Photos = Record<string, Uint8Array>;

export function ReportDocument({ model: m, photos, url }: { model: ReportModel; photos: Photos; url: string }) {
  return <PdfDocument title={m.number}><Body model={m} photos={photos} url={url} /></PdfDocument>;
}

/** The footer and watermark belong to one visit, so each visit overrides them for its own pages. */
function ForVisit({ number, watermark, children }: { number: string; watermark?: 'reprint'; children: ReactNode }) {
  const state = useRender();
  return <RenderProvider value={{ ...state, documentNumber: number, watermark: watermark ?? null }}>{children}</RenderProvider>;
}

export function CombinedReportDocument({ entries }: { entries: { model: ReportModel; photos: Photos; url: string; watermark?: 'reprint' }[] }) {
  return (
    <PdfDocument title={entries.map((e) => e.model.number).join(', ')}>
      {entries.map((e) => (
        <ForVisit key={e.model.number} number={e.model.number} watermark={e.watermark}><Body model={e.model} photos={e.photos} url={e.url} /></ForVisit>
      ))}
    </PdfDocument>
  );
}

function Body({ model: m, photos, url }: { model: ReportModel; photos: Photos; url: string }) {
  const t = useT();
  const r = (key: string, params?: Record<string, string | number>) => t(`weighbridge.report.${key}`, params);
  const item = (label: string, value: string) => ({ label: r(label), value });
  const line = (key: string, value: string) => `${r(key)}: ${value}`;
  const photoProblem = (i: ReportModel['passes'][number]['images'][number]) =>
    `${t(`weighbridge.slot.${i.slot}`)}: ${i.key ? r('unreadable') : r('missing', { reason: i.reason })}`;
  return (
    <PdfPage>
      <PdfTitle title={r(m.kind === 'full' ? 'title' : 'slipTitle')} subtitle={m.number}>
        <PdfQr value={url} size={70} caption={m.number} />
      </PdfTitle>
      <PdfKeyValueGrid columns={3} items={[
        item('type', t(`weighbridge.type.${m.type}`)),
        item('plates', m.plateMatch ? `${m.plates} (${r(m.plateMatch)})` : m.plates),
        item('party', m.party), item('item', m.item), item('allocations', m.allocations),
        item('driver', m.driver), item('operator', m.operator), item('notes', m.notes),
      ]} />
      <PdfSection title={r('readings')}>
        <PdfTable
          columns={['pass', 'time', 'weight', 'ocr', 'confidence', 'status'].map((key) => ({ key, header: r(key) }))}
          rows={m.passes.map((p) => ({ pass: t(`weighbridge.kind.${p.kind}`), time: p.time, weight: p.weight, ocr: p.ocr, confidence: p.confidence, status: r(p.status) }))}
        />
      </PdfSection>
      {m.weights ? (
        <PdfSection title={r('net')}>
          <PdfKeyValueGrid columns={3} items={[item('gross', `${m.weights.gross} kg`), item('tare', `${m.weights.tare} kg`)]} />
          <ScriptText style={{ fontSize: 20, fontWeight: 700 }}>{line('net', `${m.weights.net} kg`)}</ScriptText>
          <ScriptText>{line('stock', m.stock || r('noStock'))}</ScriptText>
        </PdfSection>
      ) : null}
      {m.passes.map((p) => {
        const found = p.images.filter((i) => photos[`${p.kind}:${i.slot}`]);
        return (
          <PdfSection key={p.kind} title={`${r('photos')} - ${t(`weighbridge.kind.${p.kind}`)}`}>
            <PdfImageGrid height={120} images={found.map((i) => ({ image: { data: photos[`${p.kind}:${i.slot}`]!, format: 'jpg' as const }, caption: `${t(`weighbridge.slot.${i.slot}`)} | ${i.time} | ${i.hash}` }))} />
            {p.images.filter((i) => !found.includes(i)).map((i) => (
              <ScriptText key={i.slot}>{photoProblem(i)}</ScriptText>
            ))}
          </PdfSection>
        );
      })}
      <ScriptText style={{ marginTop: 8 }}>{r('integrity', { events: m.events, corrections: m.corrections })}</ScriptText>
      <PdfSignatureBlock signers={[{ role: r('driver') }, { role: r('operator') }, { role: r('supervisor') }]} />
    </PdfPage>
  );
}

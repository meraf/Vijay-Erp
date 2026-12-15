import { Page, View } from '@react-pdf/renderer';
import { PdfDocument, PdfQr, ScriptText, useT } from '@/modules/print/pdf';
import { FAMILY } from '@/modules/print/pdf/fonts';
import { color, MM } from '@/modules/print/pdf/theme';
import { labelCode, type LabelData, type LabelSize } from '../lib/label';

/** Keeps a free-text value from growing past its slot, so a label never spills onto a second page. */
export const fit = (text: string, max: number) => (Array.from(text).length > max ? `${Array.from(text).slice(0, max - 1).join('')}…` : text);

function Row({ label, value, size }: { label: string; value: string; size: number }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4, marginBottom: 1.5 }} wrap={false}>
      <ScriptText style={{ width: '38%', fontSize: size * 0.85, color: color.muted }}>{label}</ScriptText>
      <ScriptText style={{ flex: 1, fontSize: size, fontWeight: 700 }}>{value}</ScriptText>
    </View>
  );
}

function LabelPage({ label, size }: { label: LabelData; size: LabelSize }) {
  const t = useT();
  const scale = Math.min(Math.max(size.widthMm / 100, 0.7), 1.6);
  const base = 9 * scale;
  const qr = Math.min(size.widthMm * 0.42, size.heightMm * 0.3) * MM;
  const bundle = label.kind === 'bundle';
  const code = labelCode(label);
  return (
    <Page size={[size.widthMm * MM, size.heightMm * MM]} wrap={false} style={{ fontFamily: FAMILY.latin, color: color.ink, padding: 4 * MM * Math.min(scale, 1.2) }}>
      <View style={{ borderBottomWidth: 1.5, borderBottomColor: color.ink, paddingBottom: 3, marginBottom: 4 }}>
        <ScriptText style={{ fontSize: base * 0.95, fontWeight: 700 }}>{fit(label.company, 60)}</ScriptText>
        <ScriptText style={{ fontSize: base * 0.8, color: color.muted }}>{bundle ? t('labels.title.bundle') : t('labels.title.batch')}</ScriptText>
      </View>
      <ScriptText style={{ fontSize: base * 1.45, fontWeight: 700, marginBottom: 2 }}>{fit(label.product, 70)}</ScriptText>
      <ScriptText style={{ fontSize: base * 1.1, marginBottom: 5 }}>{[label.size, label.grade].filter(Boolean).join('   ')}</ScriptText>
      <ScriptText style={{ fontSize: base * 0.8, color: color.muted }}>{bundle ? t('labels.fields.bundleNo') : t('labels.fields.batchNo')}</ScriptText>
      <ScriptText style={{ fontSize: base * 1.7, fontWeight: 700, marginBottom: 4 }}>{fit(code, 32)}</ScriptText>
      <Row label={t('labels.fields.batchNo')} value={bundle ? label.batchNo : ''} size={base} />
      <Row label={t('labels.fields.heatNo')} value={label.heatNo} size={base} />
      <Row label={t('labels.fields.weight')} value={label.weight} size={base} />
      <Row label={t('labels.fields.pieces')} value={label.pieces} size={base} />
      <Row label={t('labels.fields.length')} value={label.length} size={base} />
      <Row label={t('labels.fields.date')} value={label.date} size={base} />
      <View style={{ flexGrow: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }} wrap={false}>
        <PdfQr value={label.qrPayload} size={qr} />
        <ScriptText style={{ flex: 1, fontSize: base * 0.9, fontWeight: 700 }}>{fit(code, 32)}</ScriptText>
      </View>
    </Page>
  );
}

/** One page per label, in the label size set in Settings. */
export function LabelsDocument({ labels, size, title }: { labels: LabelData[]; size: LabelSize; title: string }) {
  return (
    <PdfDocument title={title}>
      {labels.map((label, index) => <LabelPage key={index} label={label} size={size} />)}
    </PdfDocument>
  );
}

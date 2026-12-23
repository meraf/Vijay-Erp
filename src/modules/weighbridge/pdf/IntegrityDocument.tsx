import { PdfDocument, PdfKeyValueGrid, PdfPage, PdfSection, PdfSignatureBlock, PdfTable, PdfTitle, ScriptText, useT } from '@/modules/print/pdf';
import type { IntegritySummary } from '../lib/integrity';

export interface IntegrityModel { label: string; checkedBy: string; summary: IntegritySummary }

export function IntegrityDocument({ model }: { model: IntegrityModel }) {
  return <PdfDocument title={model.label}><Body {...model} /></PdfDocument>;
}

function Body({ label, checkedBy, summary }: IntegrityModel) {
  const t = useT();
  const r = (key: string) => t(`wb_report.integrity.${key}`);
  const line = (key: string, value: string) => `${r(key)}: ${value}`;
  // Problems first, so they are on page one.
  const results = [...summary.results].sort((a, b) => Number(a.status === 'ok') - Number(b.status === 'ok'));
  return (
    <PdfPage>
      <PdfTitle title={r('pdfTitle')} subtitle={label} />
      <PdfKeyValueGrid columns={3} items={[
        { label: r('ok'), value: String(summary.counts.ok) },
        { label: r('altered'), value: String(summary.counts.altered) },
        { label: r('missing'), value: String(summary.counts.missing) },
      ]} />
      <PdfSection title={r('results')}>
        {results.length ? (
          <PdfTable
            columns={(['reportNo', 'pass', 'slot', 'status', 'recorded', 'actual'] as const).map((key) => ({ key, header: r(key) }))}
            rows={results.map((x) => ({
              reportNo: x.reportNo, pass: String(x.passNo), slot: t(`weighbridge.slot.${x.slot}`), status: r(x.status),
              recorded: x.sha256?.slice(0, 12) ?? '-', actual: x.actualSha256?.slice(0, 12) ?? '-',
            }))}
          />
        ) : <ScriptText>{r('none')}</ScriptText>}
      </PdfSection>
      <ScriptText>{line('digest', summary.digest)}</ScriptText>
      <ScriptText>{line('checkedBy', checkedBy)}</ScriptText>
      <PdfSignatureBlock signers={[{ role: r('checkedBy') }, { role: t('weighbridge.report.supervisor') }]} />
    </PdfPage>
  );
}

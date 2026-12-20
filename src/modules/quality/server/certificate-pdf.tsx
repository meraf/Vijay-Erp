import { serverEnv } from '@/config/env';
import { formatDate } from '@/lib/format';
import { localizedName } from '@/modules/masterdata/lib/names';
import { renderPdf } from '@/modules/print/server/render';
import type { Locale } from '@/modules/print/lib/types';
import { PdfBadge, PdfDocument, PdfKeyValueGrid, PdfPage, PdfQr, PdfSection, PdfSignatureBlock, PdfTable, PdfTitle, pdfT, type PdfColumn } from '@/modules/print/pdf';
import type { CertParamLine, CertificateContent, CertificateStatus } from '../lib/certificate';
import { QualityError } from '../lib/types';
import type { CertificateRow } from './certificates';
import { checkAuthenticity } from '../lib/certificate';

const TONE = { valid: 'pass', superseded: 'hold', revoked: 'fail' } as const;

function limitText(l: CertParamLine): string {
  if (l.comparison === 'reported_only') return '-';
  if (l.comparison === 'equals') return l.expectedText ?? '-';
  if (l.comparison === 'min') return `\u2265 ${l.limitMin}`;
  if (l.comparison === 'max') return `\u2264 ${l.limitMax}`;
  return `${l.limitMin} - ${l.limitMax}`;
}

function CertificateDocument({ cert, status, token, locale, baseUrl }: { cert: CertificateContent; status: CertificateStatus; token: string; locale: Locale; baseUrl: string }) {
  const t = (key: string, params?: Record<string, string | number>) => pdfT(locale, `quality.cert.${key}`, params);
  const name = (n: CertificateContent['product']['names']) => localizedName({ names: n }, locale);
  const columns: PdfColumn[] = [
    { key: 'parameter', header: t('parameter'), weight: 3 }, { key: 'limit', header: t('limit'), weight: 2 }, { key: 'result', header: t('result'), align: 'right', weight: 3 }, { key: 'status', header: t('verdict'), align: 'center', weight: 1.5 },
  ];
  const lines = (list: CertParamLine[]) => list.map((l) => ({
    parameter: `${name(l.names)}${l.unit ? ` (${l.unit})` : ''}`, limit: limitText(l),
    result: l.samples.map((s) => (l.samples.length > 1 ? `${s.sampleNo}: ${s.value}` : s.value)).join('   '),
    status: t(`verdictValue.${l.status}`),
  }));
  return (
    <PdfDocument title={`${t('title')} ${cert.number}`}>
      <PdfPage>
        <PdfTitle title={t('title')} subtitle={`${cert.number} \u00b7 v${cert.version}`}>
          <PdfBadge label={t(`status.${status}`)} tone={TONE[status]} />
        </PdfTitle>
        <PdfKeyValueGrid columns={3} items={[
          { label: t('issuedOn'), value: formatDate(cert.issuedAt, { locale, timeZone: serverEnv().DEFAULT_TIMEZONE }) },
          { label: t('customer'), value: cert.customer ? name(cert.customer.names) : '' },
          { label: t('order'), value: cert.orderRef ?? '' },
          { label: t('product'), value: `${name(cert.product.names)}${cert.product.grade ? ` \u00b7 ${cert.product.grade}` : ''}` },
          { label: t('heat'), value: cert.batch.heatNumber ?? '' },
          { label: t('batch'), value: `${cert.batch.batchNo}${cert.batch.rollingBatchRef ? ` \u00b7 ${cert.batch.rollingBatchRef}` : ''}` },
          { label: t('standard'), value: cert.standardText },
          { label: t('inspection'), value: cert.inspection.number },
          { label: t('covers'), value: t('coversValue', { bundles: cert.totals.bundles, pieces: cert.totals.pieces, kg: cert.totals.weightKg }) },
        ]} />
        {cert.chemical.length > 0 ? <PdfSection title={t('chemical')}><PdfTable columns={columns} rows={lines(cert.chemical)} /></PdfSection> : null}
        {cert.mechanical.length > 0 ? <PdfSection title={t('mechanical')}><PdfTable columns={columns} rows={lines(cert.mechanical)} /></PdfSection> : null}
        {cert.other.length > 0 ? <PdfSection title={t('other')}><PdfTable columns={columns} rows={lines(cert.other)} /></PdfSection> : null}
        {cert.decisions.length > 0 ? (
          <PdfSection title={t('decisions')}>
            <PdfTable columns={[{ key: 'decision', header: t('decision'), weight: 1 }, { key: 'reason', header: t('reason'), weight: 4 }]} rows={cert.decisions.map((d) => ({ decision: pdfT(locale, `quality.decision.${d.decision}`), reason: d.reason }))} />
          </PdfSection>
        ) : null}
        <PdfSection title={t('bundles')}>
          <PdfTable
            columns={[{ key: 'no', header: t('bundleNo'), weight: 3 }, { key: 'pieces', header: t('pieces'), align: 'right', weight: 1 }, { key: 'kg', header: t('weightKg'), align: 'right', weight: 2 }]}
            rows={cert.bundles.map((b) => ({ no: b.bundleNo, pieces: String(b.pieces), kg: b.weightKg }))}
            totals={{ no: t('total'), pieces: String(cert.totals.pieces), kg: cert.totals.weightKg }}
          />
        </PdfSection>
        {cert.supersedes ? <PdfKeyValueGrid columns={1} items={[{ label: t('replaces'), value: `${cert.supersedes.number} v${cert.supersedes.version}: ${cert.supersedes.reason}` }]} /> : null}
        <PdfSignatureBlock signers={[{ role: t('approvedBy'), name: cert.approver.name }]} />
        <PdfQr value={`${baseUrl}/api/verify/${token}`} size={84} caption={t('scan')} />
      </PdfPage>
    </PdfDocument>
  );
}

/** Renders the frozen content of a stored certificate. An altered record is never printed. */
export async function renderCertificatePdf(row: CertificateRow, publicKey: string | null, options: { locale: Locale; timeZone?: string; copies?: 1 | 2 }): Promise<Buffer> {
  if (checkAuthenticity(row, publicKey).authenticity === 'altered') throw new QualityError('certificate_altered', {}, 409);
  const env = serverEnv();
  const { company } = row.content;
  return renderPdf(
    <CertificateDocument cert={row.content} status={row.status} token={row.verifyToken} locale={options.locale} baseUrl={env.PUBLIC_BASE_URL.replace(/\/$/, '')} />,
    { locale: options.locale, copies: options.copies ?? 1, timeZone: options.timeZone, documentNumber: row.number, generatedAt: new Date(row.issuedAt), company: { legalName: company.legalName, address: company.address, taxIds: company.taxIds } },
  );
}

import { Image, Page, StyleSheet, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';
import { localizedName } from '@/modules/masterdata/lib/names';
import { useCopyLabel, useRender, useT } from './context';
import { FAMILY } from './fonts';
import { PdfWatermark } from './PdfWatermark';
import { ScriptText } from './ScriptText';
import { color, MM, size } from './theme';

const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: 10, borderBottomWidth: 2, borderBottomColor: color.accent, paddingBottom: 6, marginBottom: 10 },
  logo: { width: 72, height: 42, objectFit: 'contain' },
  company: { fontSize: size.company, fontWeight: 700 },
  muted: { fontSize: size.small, color: color.muted },
  taxRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  footer: { position: 'absolute', color: color.muted },
  copyBox: { alignSelf: 'center', borderWidth: 1.2, borderColor: color.ink, paddingHorizontal: 14, marginBottom: 3 },
  copyText: { fontSize: size.section, fontWeight: 700, color: color.ink },
  footerRow: { flexDirection: 'row', gap: 8, borderTopWidth: 0.7, borderTopColor: color.rule, paddingTop: 3 },
  left: { flex: 1, fontSize: size.small },
  middle: { flex: 1.4, fontSize: size.small, textAlign: 'center' },
  pageCell: { flex: 1 },
  right: { fontSize: size.small, textAlign: 'right' },
});

function PageHeader() {
  const { company, locale } = useRender();
  if (!company) return null;
  const legal = localizedName({ names: company.legalName }, locale);
  const trade = company.tradeName ? localizedName({ names: company.tradeName }, locale) : '';
  const address = company.address ? localizedName({ names: company.address }, locale) : '';
  return (
    <View fixed style={styles.header}>
      {company.logo ? <Image style={styles.logo} src={{ data: Buffer.from(company.logo.data), format: company.logo.format }} /> : null}
      <View style={{ flex: 1 }}>
        <ScriptText style={styles.company}>{legal}</ScriptText>
        {trade && trade !== legal ? <ScriptText>{trade}</ScriptText> : null}
        {address ? <ScriptText style={styles.muted}>{address}</ScriptText> : null}
        {company.taxIds?.length ? (
          <View style={styles.taxRow}>
            {company.taxIds.map((tax) => {
              const text = `${tax.label}: ${tax.value}`;
              return (
                <ScriptText key={tax.label} style={styles.muted}>
                  {text}
                </ScriptText>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function PageFooter() {
  const { documentNumber, generatedAt, locale, timeZone, copies, margins } = useRender();
  const copyLabel = useCopyLabel();
  const t = useT();
  return (
    <View fixed style={[styles.footer, { bottom: margins.bottom * MM, left: margins.left * MM, right: margins.right * MM }]}>
      {copyLabel ? <View style={styles.copyBox}><ScriptText style={styles.copyText}>{copyLabel}</ScriptText></View> : null}
      <View style={styles.footerRow}>
        <ScriptText style={styles.left}>{documentNumber ? t('pdf.documentNumber', { number: documentNumber }) : ''}</ScriptText>
        <ScriptText style={styles.middle}>{t('pdf.generatedAt', { time: formatDateTime(generatedAt, { locale, timeZone }) })}</ScriptText>
        <View
          style={styles.pageCell}
          render={({ pageNumber, totalPages }: { pageNumber: number; totalPages?: number }) => {
            // Copies are identical page groups, so numbering restarts with each.
            const perCopy = totalPages ? totalPages / copies : 1;
            return <ScriptText style={styles.right}>{t('pdf.page', { page: ((pageNumber - 1) % perCopy) + 1, total: perCopy })}</ScriptText>;
          }}
        />
      </View>
    </View>
  );
}

export function PdfPage({ children, orientation = 'portrait' }: { children: ReactNode; orientation?: 'portrait' | 'landscape' }) {
  const { paper, margins, watermark } = useRender();
  const footerRoom = useCopyLabel() ? 50 : 30;
  return (
    <Page
      size={paper}
      orientation={orientation}
      style={{
        fontFamily: FAMILY.latin, fontSize: size.body, color: color.ink,
        paddingTop: margins.top * MM, paddingLeft: margins.left * MM, paddingRight: margins.right * MM,
        paddingBottom: margins.bottom * MM + footerRoom,
      }}
    >
      <PageHeader />
      {children}
      {watermark ? <PdfWatermark kind={watermark} /> : null}
      <PageFooter />
    </Page>
  );
}

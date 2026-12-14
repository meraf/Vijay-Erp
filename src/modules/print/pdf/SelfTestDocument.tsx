import { View } from '@react-pdf/renderer';
import type { Locale, PrintOptions } from '../lib/types';
import { LOCALES } from '../lib/types';
import { useT } from './context';
import { PdfBadge } from './PdfBadge';
import { PdfDocument } from './PdfDocument';
import { PdfImageGrid } from './PdfImageGrid';
import { PdfKeyValueGrid } from './PdfKeyValueGrid';
import { PdfPage } from './PdfPage';
import { PdfQr } from './PdfQr';
import { PdfSection } from './PdfSection';
import { PdfSignatureBlock } from './PdfSignatureBlock';
import { PdfTable } from './PdfTable';
import { PdfTitle } from './PdfTitle';
import { pdfT } from './translate';

/** A 96 x 64 JPEG: the circle shows at once if a picture is stretched. */
const TEST_JPEG = Buffer.from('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', 'base64');
const picture = { data: TEST_JPEG, format: 'jpg' as const };

/** Font test data: deliberately identical in every document language. */
const SAMPLES = {
  english: 'The quick brown fox jumps over the lazy dog.',
  hindi: 'हिन्दी क्षेत्र विद्यालय श्रेणी कार्यालय निर्माण धर्म ज्ञान त्रुटि स्थिति सिंक किलोग्राम',
  amharic: 'የብረት ፋብሪካ ጠቅላላ ክብደት፣ የተጣራ ክብደት። ፊደል ቋንቋ ጐጓ',
  oromo: "Ulfaatina waliigalaa, ulfaatina qulqulluu, warshaa sibiilaa, bu'aa",
  numbers: '0123456789   1,234,567.890   -45.6%',
  mixed: 'B-0001 / बैच संख्या / የምድብ ቁጥር / 16 mm, 500 MPa',
} as const;

export function selfTestOptions(locale: Locale): Partial<PrintOptions> {
  const names = (key: string) => Object.fromEntries(LOCALES.map((l) => [l, pdfT(l, key)]));
  return {
    documentNumber: 'SELFTEST-1',
    watermark: 'duplicate',
    company: {
      legalName: names('pdf.selftest.company'),
      address: names('pdf.selftest.address'),
      taxIds: [{ label: pdfT(locale, 'pdf.selftest.taxLabel'), value: '0000000000' }],
      logo: picture,
    },
  };
}

export function SelfTestDocument({ url, rows = 60 }: { url: string; rows?: number }) {
  const t = useT();
  const s = (key: string, params?: Record<string, string | number>) => t(`pdf.selftest.${key}`, params);
  const statuses = [s('pass'), s('fail'), s('hold')];
  const sizes = [8, 10, 12, 16, 20, 25, 32];
  return (
    <PdfDocument title={s('title')}>
      <PdfPage>
        <PdfTitle title={s('title')} subtitle={s('intro')} />
        <PdfSection title={s('scriptsHeading')}>
          <PdfKeyValueGrid columns={1} items={Object.entries(SAMPLES).map(([key, value]) => ({ label: s(key), value }))} />
        </PdfSection>
        <PdfSection title={s('longHeading')}>
          <PdfKeyValueGrid columns={1} items={[{ label: s('longHeading'), value: s('longText') }]} />
        </PdfSection>
        <PdfSection title={s('statusHeading')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <PdfBadge tone="pass" label={s('pass')} />
            <PdfBadge tone="fail" label={s('fail')} />
            <PdfBadge tone="hold" label={s('hold')} />
          </View>
        </PdfSection>
        <PdfSection title={s('photosHeading')}>
          <PdfImageGrid height={90} images={[1, 2].map((number) => ({ image: picture, caption: s('photoCaption', { number }) }))} />
        </PdfSection>
        <PdfSection title={s('tableHeading')}>
          <PdfTable
            columns={[
              { key: 'no', header: s('number'), weight: 8 },
              { key: 'item', header: s('item'), weight: 50 },
              { key: 'quantity', header: s('quantity'), align: 'right', weight: 22 },
              { key: 'status', header: s('status'), weight: 20 },
            ]}
            rows={Array.from({ length: rows }, (_, i) => ({
              no: String(i + 1),
              item: s('itemName', { size: sizes[i % sizes.length]! }),
              quantity: `${1000 + i * 37}.500`,
              status: statuses[i % statuses.length]!,
            }))}
          />
        </PdfSection>
        <PdfSection title={s('qrHeading')}>
          <View style={{ flexDirection: 'row', gap: 18 }} wrap={false}>
            <PdfQr value={url} caption={s('qrCaption')} />
            <View style={{ flex: 1 }}>
              <PdfSignatureBlock signers={[{ role: s('operator') }, { role: s('supervisor') }]} />
            </View>
          </View>
        </PdfSection>
      </PdfPage>
    </PdfDocument>
  );
}

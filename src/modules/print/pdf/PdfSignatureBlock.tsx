import { Image, View } from '@react-pdf/renderer';
import type { ImageData } from '../lib/types';
import { useT } from './context';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

export function PdfSignatureBlock({ signers }: { signers: { role: string; name?: string; signature?: ImageData }[] }) {
  const t = useT();
  const line = { borderBottomWidth: 0.8, borderBottomColor: color.ink };
  return (
    <View style={{ flexDirection: 'row', gap: 18, marginTop: 14 }} wrap={false}>
      {signers.map((signer, index) => (
        <View key={index} style={{ flex: 1 }}>
          <ScriptText style={{ fontWeight: 700 }}>{signer.role}</ScriptText>
          <ScriptText>{t('pdf.nameLine', { name: signer.name ?? '' })}</ScriptText>
          <View style={[line, { height: 34, justifyContent: 'flex-end' }]}>
            {signer.signature ? (
              <Image src={{ data: Buffer.from(signer.signature.data), format: signer.signature.format }} style={{ height: 32, objectFit: 'contain' }} />
            ) : null}
          </View>
          <ScriptText style={{ fontSize: size.small }}>{t('pdf.signature')}</ScriptText>
          <View style={[line, { height: 18 }]} />
          <ScriptText style={{ fontSize: size.small }}>{t('pdf.date')}</ScriptText>
        </View>
      ))}
    </View>
  );
}

import { View } from '@react-pdf/renderer';
import type { Watermark } from '../lib/types';
import { useT } from './context';
import { ScriptText } from './ScriptText';

export function PdfWatermark({ kind }: { kind: Watermark }) {
  const t = useT();
  return (
    <View fixed style={{ position: 'absolute', top: '42%', left: 0, right: 0, alignItems: 'center', opacity: 0.13, transform: 'rotate(-30deg)' }}>
      <ScriptText style={{ fontSize: 60, fontWeight: 700 }}>{t(`pdf.watermark.${kind}`)}</ScriptText>
    </View>
  );
}

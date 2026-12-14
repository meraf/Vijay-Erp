import { View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

/** `children` sits to the right of the title, e.g. a badge or QR code. */
export function PdfTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 4 }} wrap={false}>
      <View style={{ flex: 1 }}>
        <ScriptText style={{ fontSize: size.title, fontWeight: 700 }}>{title}</ScriptText>
        {subtitle ? <ScriptText style={{ color: color.muted }}>{subtitle}</ScriptText> : null}
      </View>
      {children}
    </View>
  );
}

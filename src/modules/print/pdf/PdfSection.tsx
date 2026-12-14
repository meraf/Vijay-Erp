import { View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

export function PdfSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 9 }}>
      {/* minPresenceAhead keeps the heading with what follows it. */}
      <View minPresenceAhead={48} style={{ borderBottomWidth: 0.7, borderBottomColor: color.rule, marginBottom: 5 }}>
        <ScriptText style={{ fontSize: size.section, fontWeight: 700 }}>{title}</ScriptText>
      </View>
      {children}
    </View>
  );
}

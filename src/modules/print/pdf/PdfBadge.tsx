import { View } from '@react-pdf/renderer';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

const tones = { pass: color.pass, fail: color.fail, hold: color.hold, neutral: color.muted };

export function PdfBadge({ label, tone = 'neutral' }: { label: string; tone?: keyof typeof tones }) {
  return (
    <View style={{ borderWidth: 1.2, borderColor: tones[tone], borderRadius: 3, paddingHorizontal: 7, alignSelf: 'flex-start' }}>
      <ScriptText style={{ color: tones[tone], fontWeight: 700, fontSize: size.body }}>{label}</ScriptText>
    </View>
  );
}

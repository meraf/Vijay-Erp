import { View } from '@react-pdf/renderer';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

export function PdfKeyValueGrid({ items, columns = 2 }: { items: { label: string; value: string }[]; columns?: 1 | 2 | 3 | 4 }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {items.map((item, index) => (
        <View key={index} wrap={false} style={{ width: `${100 / columns}%`, paddingRight: 8, paddingBottom: 5 }}>
          <ScriptText style={{ fontSize: size.small, color: color.muted }}>{item.label}</ScriptText>
          <ScriptText>{item.value || '-'}</ScriptText>
        </View>
      ))}
    </View>
  );
}

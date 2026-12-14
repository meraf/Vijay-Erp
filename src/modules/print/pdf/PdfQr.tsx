import { Path, Rect, Svg, View } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { assertQrValue } from '@/lib/qr';
import { ScriptText } from './ScriptText';
import { size as fontSize } from './theme';

/** Vector QR code with the standard four-module quiet zone, sharp at any print resolution. */
export function PdfQr({ value, size = 90, caption }: { value: string; size?: number; caption?: string }) {
  assertQrValue(value);
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const quiet = 4;
  let path = '';
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.data[y * modules.size + x]) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  }
  const box = modules.size + quiet * 2;
  return (
    <View style={{ width: size, alignItems: 'center' }} wrap={false}>
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`}>
        <Rect x={0} y={0} width={box} height={box} fill="#ffffff" />
        <Path d={path} fill="#000000" />
      </Svg>
      {caption ? <ScriptText style={{ fontSize: fontSize.small, textAlign: 'center' }}>{caption}</ScriptText> : null}
    </View>
  );
}

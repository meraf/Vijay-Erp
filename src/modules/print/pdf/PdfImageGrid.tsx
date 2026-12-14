import { Image, View } from '@react-pdf/renderer';
import type { ImageData } from '../lib/types';
import { ScriptText } from './ScriptText';
import { color, size } from './theme';

/** Pictures keep their aspect ratio inside equal frames. Pass JPEG bytes read from storage. */
export function PdfImageGrid({ images, columns = 2, height = 150 }: { images: { image: ImageData; caption: string }[]; columns?: 2 | 3; height?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 }}>
      {images.map(({ image, caption }, index) => (
        <View key={index} wrap={false} style={{ width: `${100 / columns}%`, paddingHorizontal: 3, marginBottom: 6 }}>
          <View style={{ height, backgroundColor: color.faint }}>
            <Image src={{ data: Buffer.from(image.data), format: image.format }} style={{ width: '100%', height, objectFit: 'contain' }} />
          </View>
          <ScriptText style={{ fontSize: size.small }}>{caption}</ScriptText>
        </View>
      ))}
    </View>
  );
}

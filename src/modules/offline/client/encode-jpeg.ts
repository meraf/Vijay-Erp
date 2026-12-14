import { OfflineError } from './types';

export const IMAGE_TARGET_BYTES = 3_500_000;
const MAX_QUALITY = 0.92;
const MIN_QUALITY = 0.5;
const MIN_EDGE = 640;

export interface JpegCodec<S> {
  decode(blob: Blob): Promise<{ source: S; width: number; height: number }>;
  encode(source: S, width: number, height: number, quality: number): Promise<Blob>;
  release?(source: S): void;
}

/** 'from-image' applies the camera's EXIF rotation, so the result looks exactly like the original. */
const browserCodec: JpegCodec<ImageBitmap> = {
  async decode(blob) {
    const source = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { source, width: source.width, height: source.height };
  },
  async encode(source, width, height, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new OfflineError('image_unreadable');
    context.fillStyle = '#ffffff'; // JPEG has no transparency.
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    return new Promise((resolve, reject) =>
      canvas.toBlob((out) => (out ? resolve(out) : reject(new OfflineError('image_unreadable'))), 'image/jpeg', quality));
  },
  release: (source) => source.close(),
};

/** Highest quality that fits; shrinks the picture only when the lowest quality is still too big. */
export async function encodeJpegUnder<S = ImageBitmap>(
  blob: Blob,
  maxBytes: number = IMAGE_TARGET_BYTES,
  codec: JpegCodec<S> = browserCodec as unknown as JpegCodec<S>,
): Promise<Blob> {
  if (blob.type === 'image/jpeg' && blob.size <= maxBytes) return blob;
  const image = await codec.decode(blob).catch(() => {
    throw new OfflineError('image_unreadable');
  });
  try {
    for (let scale = 1; ; scale *= 0.8) {
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const encode = (quality: number) => codec.encode(image.source, width, height, quality);
      const best = await encode(MAX_QUALITY);
      if (best.size <= maxBytes) return best;
      let fit = await encode(MIN_QUALITY);
      if (fit.size <= maxBytes) {
        let low = MIN_QUALITY;
        let high = MAX_QUALITY;
        for (let step = 0; step < 4; step++) {
          const middle = (low + high) / 2;
          const candidate = await encode(middle);
          if (candidate.size <= maxBytes) {
            fit = candidate;
            low = middle;
          } else high = middle;
        }
        return fit;
      }
      if (Math.max(width, height) <= MIN_EDGE) throw new OfflineError('blob_too_large', { maxBytes });
    }
  } finally {
    codec.release?.(image.source);
  }
}

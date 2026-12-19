'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button, FileDropzone } from '@/components/ui';
import { MAX_IMAGE_BYTES, type StoredImage } from '../lib/company';

const MAX_SIDE = 800;
/** Pictures are shrunk in the browser, so a phone photo may be large when picked. */
const PICK_LIMIT_BYTES = 12_000_000;

/** Shrinks the picked picture in the browser until it fits the stored limit; PNG stays PNG (transparency), others become JPEG. */
async function toStored(file: File): Promise<StoredImage> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  let width = Math.max(1, Math.round(bitmap.width * scale));
  let height = Math.max(1, Math.round(bitmap.height * scale));
  const png = file.type === 'image/png';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas_unavailable');
    if (!png) { context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height); }
    context.drawImage(bitmap, 0, 0, width, height);
    const url = canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85);
    const data = url.slice(url.indexOf(',') + 1);
    if (Math.floor((data.length * 3) / 4) <= MAX_IMAGE_BYTES) { bitmap.close(); return { mime: png ? 'image/png' : 'image/jpeg', data }; }
    width = Math.max(1, Math.round(width * 0.75));
    height = Math.max(1, Math.round(height * 0.75));
  }
  bitmap.close();
  throw new Error('image_too_large');
}

export interface ImagePickerProps {
  label: string;
  hint: string;
  value: StoredImage;
  onChange: (value: StoredImage) => void;
  onError: (code: 'notImage' | 'tooLarge') => void;
  disabled?: boolean;
  /** Dark preview background for the print/stamp variants that are drawn on paper. */
  paper?: boolean;
}

export function ImagePicker({ label, hint, value, onChange, onError, disabled, paper }: ImagePickerProps) {
  const t = useTranslations('company.images');
  const id = useId();

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try { onChange(await toStored(file)); } catch { onError('tooLarge'); }
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div>
        <p id={`${id}-l`} className="text-sm font-semibold leading-snug">{label}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className={`flex h-28 items-center justify-center overflow-hidden rounded-md border border-dashed border-border ${paper ? 'bg-white' : 'bg-muted'}`}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL of the stored picture
          <img src={`data:${value.mime};base64,${value.data}`} alt={label} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="px-2 text-center text-sm text-muted-foreground">{t('none')}</span>
        )}
      </div>
      <FileDropzone
        accept={['image/png', 'image/jpeg']}
        maxSizeBytes={PICK_LIMIT_BYTES}
        disabled={disabled}
        onFiles={(files) => void pick(files[0])}
        onReject={(rejections) => onError(rejections[0]?.code === 'tooLarge' ? 'tooLarge' : 'notImage')}
        capture="environment"
      />
      {value ? (
        <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)} className="self-start">
          <Trash2 className="size-5" aria-hidden="true" />
          {t('remove')}
        </Button>
      ) : null}
    </div>
  );
}

'use client';

import { Camera, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type DragEvent } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { formatBytes, validateFiles, type Rejection } from './file-logic';

export interface FileDropzoneProps {
  /** Receives only files that passed the checks. */
  onFiles: (files: File[]) => void;
  onReject?: (rejections: Rejection[]) => void;
  /** MIME types ('image/jpeg', 'image/*') and extensions ('.pdf'). Empty = anything. */
  accept?: readonly string[];
  maxSizeBytes?: number;
  maxFiles?: number;
  /** Files already chosen, counted against maxFiles. */
  existingCount?: number;
  multiple?: boolean;
  /** Adds a "Take a photo" button on touch devices that opens the back ('environment') or front ('user') camera. */
  capture?: 'environment' | 'user';
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  className?: string;
}

const hintTypes = (accept?: readonly string[]) =>
  (accept ?? [])
    .filter((a) => !a.endsWith('/*'))
    .map((a) => (a.startsWith('.') ? a.slice(1) : (a.split('/')[1] ?? a)).toUpperCase())
    .join(', ');

export function FileDropzone({ onFiles, onReject, accept, maxSizeBytes, maxFiles, existingCount = 0, multiple = false, capture, disabled, invalid, id, className }: FileDropzoneProps) {
  const t = useTranslations('ui');
  const auto = useId();
  const inputId = id ?? auto;
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problems, setProblems] = useState<Rejection[]>([]);

  const take = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    const limit = multiple ? maxFiles : 1;
    const { accepted, rejected } = validateFiles(files, { accept, maxSizeBytes, maxFiles: limit, existing: multiple ? existingCount : 0 });
    setProblems(rejected);
    if (rejected.length > 0) onReject?.(rejected);
    if (accepted.length > 0) onFiles(accepted);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) take(e.dataTransfer.files);
  };
  const types = hintTypes(accept);
  const acceptAttr = accept && accept.length > 0 ? accept.join(',') : undefined;
  const message = (p: Rejection) =>
    p.code === 'tooLarge'
      ? t('dropzone.tooLarge', { name: p.file.name, max: formatBytes(maxSizeBytes ?? 0) })
      : p.code === 'wrongType'
        ? t('dropzone.wrongType', { name: p.file.name })
        : t('dropzone.tooMany', { max: Math.max(0, (maxFiles ?? 1) - existingCount) });

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn(
          'flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
          over ? 'border-primary bg-primary-soft' : invalid ? 'border-danger' : 'border-border-strong bg-card',
          disabled && 'opacity-60',
        )}
      >
        <Upload aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="max-w-sm break-words text-base">{over ? t('dropzone.dropHere') : t('dropzone.prompt')}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" disabled={disabled} onClick={() => picker.current?.click()}>
            {multiple ? t('dropzone.choose') : t('dropzone.chooseOne')}
          </Button>
          {capture ? (
            <Button variant="outline" disabled={disabled} className="hidden [@media(pointer:coarse)]:inline-flex" onClick={() => camera.current?.click()}>
              <Camera aria-hidden="true" className="size-5" />
              {t('dropzone.takePhoto')}
            </Button>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {[maxSizeBytes ? t('dropzone.maxSize', { size: formatBytes(maxSizeBytes) }) : '', types ? t('dropzone.allowed', { types }) : ''].filter(Boolean).join(' · ')}
        </p>
        <input
          ref={picker}
          id={inputId}
          type="file"
          className="sr-only"
          tabIndex={-1}
          accept={acceptAttr}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
        {capture ? (
          <input
            ref={camera}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept="image/*"
            capture={capture}
            disabled={disabled}
            onChange={(e) => {
              take(e.target.files);
              e.target.value = '';
            }}
          />
        ) : null}
      </div>
      {problems.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-danger">
          {problems.map((p, i) => (
            <li key={`${p.file.name}-${i}`} className="break-words">
              {message(p)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as VisuallyHidden from '@radix-ui/react-visually-hidden';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';
import { clampOffset, clampScale, MIN_SCALE, wrapIndex, zoomAround, type Offset } from './viewer-logic';

export interface ViewerImage {
  src: string;
  /** Already translated description. */
  alt: string;
  caption?: ReactNode;
}

export interface ImageViewerProps {
  images: readonly ViewerImage[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  index: number;
  onIndexChange: (index: number) => void;
}

const STEP = 1.25;
const PAN = 60;
const light = 'text-white hover:bg-white/15 hover:text-white disabled:opacity-40';

/** Full-screen picture viewer. Wheel, pinch, double tap and + / - zoom; drag moves; arrows change picture (or move when zoomed); Esc closes. */
export function ImageViewer({ images, open, onOpenChange, index, onIndexChange }: ImageViewerProps) {
  const t = useTranslations('ui');
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Offset>());
  const gesture = useRef<{ dist: number; scale: number } | null>(null);
  const [scale, setScale] = useState(MIN_SCALE);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const count = images.length;
  const current = images[wrapIndex(index, count)];

  useEffect(() => {
    setScale(MIN_SCALE);
    setOffset({ x: 0, y: 0 });
  }, [index, open]);

  const size = () => {
    const r = frame.current?.getBoundingClientRect();
    return { width: r?.width ?? 0, height: r?.height ?? 0 };
  };
  const centre = (clientX: number, clientY: number): Offset => {
    const r = frame.current?.getBoundingClientRect();
    return r ? { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) } : { x: 0, y: 0 };
  };
  const zoomTo = (next: number, at: Offset = { x: 0, y: 0 }) => {
    const r = zoomAround(scale, offset, next, at, size());
    setScale(r.scale);
    setOffset(r.offset);
  };
  const go = (delta: number) => {
    if (count > 1) onIndexChange(wrapIndex(index + delta, count));
  };
  const reset = () => {
    setScale(MIN_SCALE);
    setOffset({ x: 0, y: 0 });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const pan = (dx: number, dy: number) => setOffset((o) => clampOffset({ x: o.x + dx, y: o.y + dy }, scale, size()));
    switch (e.key) {
      case '+':
      case '=':
        zoomTo(scale * STEP);
        break;
      case '-':
      case '_':
        zoomTo(scale / STEP);
        break;
      case '0':
        reset();
        break;
      case 'ArrowLeft':
        if (scale > MIN_SCALE) pan(PAN, 0);
        else go(-1);
        break;
      case 'ArrowRight':
        if (scale > MIN_SCALE) pan(-PAN, 0);
        else go(1);
        break;
      case 'ArrowUp':
        if (scale > MIN_SCALE) pan(0, PAN);
        break;
      case 'ArrowDown':
        if (scale > MIN_SCALE) pan(0, -PAN);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const onWheel = (e: WheelEvent) => zoomTo(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), centre(e.clientX, e.clientY));
  const onPointerDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values()) as [Offset, Offset];
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale };
    }
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = Array.from(pointers.current.values()) as [Offset, Offset];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo(gesture.current.scale * (dist / gesture.current.dist), centre((a.x + b.x) / 2, (a.y + b.y) / 2));
    } else if (pointers.current.size === 1 && scale > MIN_SCALE) {
      setOffset((o) => clampOffset({ x: o.x + e.clientX - prev.x, y: o.y + e.clientY - prev.y }, scale, size()));
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (pointers.current.size === 0) setDragging(false);
  };

  if (!current) return null;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 animate-fade-in" />
        <DialogPrimitive.Content
          onKeyDown={onKeyDown}
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col text-white focus:outline-none"
        >
          <VisuallyHidden.Root asChild>
            <DialogPrimitive.Title>{t('imageViewer.title')}</DialogPrimitive.Title>
          </VisuallyHidden.Root>
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <p className="text-base font-medium" aria-live="polite">
              {t('imageViewer.counter', { current: wrapIndex(index, count) + 1, total: count })}
            </p>
            <div className="flex items-center gap-1">
              <span className="px-2 text-sm tabular-nums" aria-hidden="true">
                {t('imageViewer.zoom', { percent: Math.round(scale * 100) })}
              </span>
              <IconButton className={light} label={t('imageViewer.zoomOut')} icon={<Minus className="size-5" />} disabled={scale <= MIN_SCALE} onClick={() => zoomTo(scale / STEP)} />
              <IconButton className={light} label={t('imageViewer.zoomIn')} icon={<Plus className="size-5" />} onClick={() => zoomTo(scale * STEP)} />
              <IconButton className={light} label={t('imageViewer.reset')} icon={<RotateCcw className="size-5" />} disabled={scale === MIN_SCALE} onClick={reset} />
              <DialogPrimitive.Close asChild>
                <IconButton className={light} label={t('overlay.close')} icon={<X className="size-5" />} />
              </DialogPrimitive.Close>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            <div
              ref={frame}
              className={cn('flex h-full w-full touch-none select-none items-center justify-center overflow-hidden', scale > MIN_SCALE ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in')}
              onWheel={onWheel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={(e) => (scale > MIN_SCALE ? reset() : zoomTo(2.5, centre(e.clientX, e.clientY)))}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- stored photos come from the storage adapter, not the image optimiser */}
              <img
                src={current.src}
                alt={current.alt}
                draggable={false}
                className={cn('max-h-full max-w-full object-contain', !dragging && 'transition-transform duration-100')}
                style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})` }}
              />
            </div>
            {count > 1 ? (
              <>
                <IconButton size="lg" className={cn(light, 'absolute start-2 top-1/2 -translate-y-1/2 bg-black/40')} label={t('imageViewer.previous')} icon={<ChevronLeft className="size-6 rtl:rotate-180" />} onClick={() => go(-1)} />
                <IconButton size="lg" className={cn(light, 'absolute end-2 top-1/2 -translate-y-1/2 bg-black/40')} label={t('imageViewer.next')} icon={<ChevronRight className="size-6 rtl:rotate-180" />} onClick={() => go(1)} />
              </>
            ) : null}
          </div>
          <div className="flex flex-col items-center gap-1 px-4 py-3 text-center">
            {current.caption ? <p className="max-w-3xl break-words text-base">{current.caption}</p> : null}
            <p className="text-sm text-white/70">{t('imageViewer.hint')}</p>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

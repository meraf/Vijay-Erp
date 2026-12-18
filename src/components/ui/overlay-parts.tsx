'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconButton } from './IconButton';

/** Backdrop shared by Dialog and Sheet. */
export const backdropClass = 'fixed inset-0 z-50 bg-foreground/50 animate-fade-in';

/** Round close button with a translated accessible name. Must sit inside a Dialog or Sheet content. */
export function OverlayCloseButton({ className }: { className?: string }) {
  const t = useTranslations('ui');
  return (
    <DialogPrimitive.Close asChild>
      <IconButton label={t('overlay.close')} icon={<X className="size-5" />} variant="ghost" className={className} />
    </DialogPrimitive.Close>
  );
}

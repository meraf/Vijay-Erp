'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import { cn } from '@/lib/cn';
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './Dialog';
import { backdropClass, OverlayCloseButton } from './overlay-parts';

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetHeader = DialogHeader;
export const SheetBody = DialogBody;
export const SheetFooter = DialogFooter;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;

const sheetVariants = cva(
  'fixed z-50 flex flex-col border-border bg-popover pb-[env(safe-area-inset-bottom)] text-popover-foreground shadow-lg animate-fade-in focus:outline-none',
  {
    variants: {
      side: {
        right: 'inset-y-0 end-0 h-dvh w-full max-w-md border-s',
        left: 'inset-y-0 start-0 h-dvh w-full max-w-md border-e',
        bottom: 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl border-t',
        /** Bottom sheet on phones, side panel from the sm breakpoint up. */
        auto:
          'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl border-t sm:inset-y-0 sm:end-0 sm:start-auto sm:h-dvh sm:max-h-none sm:max-w-md sm:rounded-none sm:border-s sm:border-t-0',
      },
    },
    defaultVariants: { side: 'auto' },
  },
);

export interface SheetContentProps extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, VariantProps<typeof sheetVariants> {
  hideClose?: boolean;
}

export const SheetContent = forwardRef<ElementRef<typeof DialogPrimitive.Content>, SheetContentProps>(function SheetContent(
  { className, side, hideClose = false, children, ...props },
  ref,
) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={backdropClass} />
      <DialogPrimitive.Content ref={ref} className={cn(sheetVariants({ side }), className)} {...props}>
        {children}
        {hideClose ? null : <OverlayCloseButton className="absolute end-2 top-2" />}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
});

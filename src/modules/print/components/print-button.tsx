'use client';

import { Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, type ButtonProps } from '@/components/ui';
import { PrintDialog, type PrintDialogProps } from './print-dialog';

export interface PrintButtonProps extends Omit<PrintDialogProps, 'open' | 'onOpenChange'> {
  /** Already translated button text; defaults to "Print". */
  label?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
  /** Pages pass whether the user holds `print.use`; without it nothing is rendered. */
  canPrint?: boolean;
}

/** A button that opens the print dialog for one document. */
export function PrintButton({ label, variant = 'secondary', size = 'md', className, canPrint = true, ...dialog }: PrintButtonProps) {
  const t = useTranslations('print');
  const [open, setOpen] = useState(false);
  if (!canPrint) return null;
  return (
    <>
      <Button variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        <Printer className="size-5" aria-hidden />{label ?? t('dialog.print')}
      </Button>
      {open ? <PrintDialog {...dialog} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

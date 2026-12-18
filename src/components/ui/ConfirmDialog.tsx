'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './Dialog';

export interface ConfirmOptions {
  /** Defaults to the shared "Are you sure?" text. */
  title?: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger paints the confirm button red and focuses Cancel first. */
  tone?: 'default' | 'danger';
}

export interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs when the person confirms. If it returns a promise the dialog stays open, showing a busy button, until it settles. */
  onConfirm: () => void | Promise<void>;
}

/** Controlled confirmation. For one-off questions in event handlers prefer `useConfirm()`. */
export function ConfirmDialog({ open, onOpenChange, onConfirm, title, description, confirmLabel, cancelLabel, tone = 'default' }: ConfirmDialogProps) {
  const t = useTranslations('ui');
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent size="sm" hideClose>
        <DialogHeader className="pe-5">
          <DialogTitle>{title ?? t('confirm.title')}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogFooter className="border-t-0 pt-2">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {cancelLabel ?? t('confirm.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={() => void handleConfirm()}>
            {confirmLabel ?? t('confirm.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Pending = { options: ConfirmOptions; resolve: (answer: boolean) => void };
type ConfirmFn = (options?: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Mount once near the root (Providers does). Gives every screen the promise-style `useConfirm()`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);

  const settle = useCallback((answer: boolean) => {
    const item = current.current;
    if (!item) return;
    current.current = null;
    setPending(null);
    item.resolve(answer);
  }, []);

  const confirm = useCallback<ConfirmFn>((options = {}) => {
    // A second question replaces the first, which counts as "no".
    current.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const item = { options, resolve };
      current.current = item;
      setPending(item);
    });
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) settle(false);
        }}
        onConfirm={() => settle(true)}
        {...(pending?.options ?? {})}
      />
    </ConfirmContext.Provider>
  );
}

/**
 * Promise-style confirmation: `if (!(await confirm({ title, description, tone: 'danger' }))) return;`
 * Resolves true on Confirm, false on Cancel, Escape or a click outside.
 */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('confirm_provider_missing');
  return confirm;
}

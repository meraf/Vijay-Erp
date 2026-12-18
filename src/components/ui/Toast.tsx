'use client';

import * as ToastPrimitive from '@radix-ui/react-toast';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';
import { dismissToast, useToast, type ToastTone } from './use-toast';

const toneStyle: Record<ToastTone, string> = {
  default: 'border-border',
  success: 'border-success',
  warning: 'border-warning',
  danger: 'border-danger',
  info: 'border-primary',
};

const toneIcon: Record<ToastTone, ReactNode> = {
  default: null,
  success: <CheckCircle2 className="size-6 text-success" />,
  warning: <AlertTriangle className="size-6 text-warning" />,
  danger: <XCircle className="size-6 text-danger" />,
  info: <Info className="size-6 text-primary" />,
};

/** Renders the toasts raised with `toast()` / `useToast()`. Mount once near the root. */
export function Toaster() {
  const t = useTranslations('ui');
  const { toasts } = useToast();
  return (
    <ToastPrimitive.Provider swipeDirection="right" label={t('toast.region')}>
      {toasts.map((item) => {
        const tone = item.tone ?? 'default';
        const duration = item.duration ?? (tone === 'danger' ? 8000 : 5000);
        return (
          <ToastPrimitive.Root
            key={item.id}
            type={tone === 'danger' || tone === 'warning' ? 'foreground' : 'background'}
            duration={Number.isFinite(duration) ? duration : 2_147_483_647}
            onOpenChange={(open) => {
              if (!open) dismissToast(item.id);
            }}
            className={cn(
              'relative flex w-full items-start gap-3 rounded-lg border-s-4 border-y border-e bg-popover p-4 pe-14 text-popover-foreground shadow-lg animate-fade-in',
              toneStyle[tone],
            )}
          >
            {toneIcon[tone] ? <span aria-hidden="true" className="mt-0.5 shrink-0">{toneIcon[tone]}</span> : null}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <ToastPrimitive.Title className="text-base font-semibold leading-snug">{item.title}</ToastPrimitive.Title>
              {item.description ? (
                <ToastPrimitive.Description className="text-sm text-muted-foreground">{item.description}</ToastPrimitive.Description>
              ) : null}
              {item.action ? (
                <ToastPrimitive.Action
                  altText={item.action.label}
                  onClick={item.action.onClick}
                  className="mt-1 inline-flex min-h-touch items-center self-start rounded-md px-2 text-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.action.label}
                </ToastPrimitive.Action>
              ) : null}
            </div>
            <ToastPrimitive.Close asChild>
              <IconButton label={t('toast.dismiss')} icon={<X className="size-5" />} size="sm" className="absolute end-1 top-1" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        );
      })}
      <ToastPrimitive.Viewport className="fixed inset-x-0 bottom-0 z-[100] m-0 flex max-h-dvh list-none flex-col gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none sm:inset-x-auto sm:end-0 sm:w-[26rem]" />
    </ToastPrimitive.Provider>
  );
}

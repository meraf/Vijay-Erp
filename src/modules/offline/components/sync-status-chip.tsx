'use client';

import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw, ServerOff, UploadCloud } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Popover, PopoverContent, PopoverTrigger, StatusPill } from '@/components/ui';
import { buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { Link } from '@/i18n/navigation';
import { useConnectivity, useHeadOfficeStatus, useOutbox } from '../client/hooks';
import { offlineRuntime } from '../client/runtime';
import { chipCount, chipLevel, chipTone, headOfficeTone, type ChipLevel } from '../lib/status-view';

const icons: Record<ChipLevel, typeof CheckCircle2> = {
  ok: CheckCircle2, pending: UploadCloud, failed: AlertTriangle, offline: CloudOff, unreachable: ServerOff,
};
const tint: Record<ChipLevel, string> = {
  ok: 'border-success/40 bg-success-soft', pending: 'border-primary/40 bg-primary-soft', failed: 'border-danger/40 bg-danger-soft',
  offline: 'border-warning/50 bg-warning-soft', unreachable: 'border-warning/50 bg-warning-soft',
};

/** Header widget: connection, items waiting and items that need attention, with details in a popover. */
export function SyncStatusChip() {
  const t = useTranslations('offline');
  const ts = useTranslations('sync');
  const format = useFormatter();
  const { status, lastSuccessAt } = useConnectivity();
  const view = useOutbox();
  const head = useHeadOfficeStatus().data ?? null;
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  const summary = view?.summary ?? null;
  const level = chipLevel(status, summary);
  const Icon = icons[level];
  const count = chipCount(summary);
  const stateText = level === 'ok' ? t('connection.online') : level === 'failed' ? ts('summary.failed', { count: summary?.failed ?? 0 }) : level === 'pending' ? ts('summary.pending', { count: (summary?.pending ?? 0) + (summary?.held ?? 0) }) : t(`connection.${status}`);

  async function checkNow() {
    setChecking(true);
    try {
      const runtime = offlineRuntime();
      await runtime.connectivity.check();
      await runtime.outbox.retryPending();
    } finally {
      setChecking(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${t('chip.label')}: ${stateText}`}
          data-level={level}
          className={cn(
            'inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold text-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            tint[level],
          )}
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className="hidden max-w-40 truncate lg:inline">{stateText}</span>
          {count > 0 ? <span aria-hidden="true" className="min-w-5 rounded-full bg-foreground px-1.5 text-center text-xs font-bold leading-5 text-background">{count > 99 ? '99+' : count}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] space-y-3">
        <div className="flex items-start gap-3">
          <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">{t(`connection.${status}`)}</p>
            <p className="text-sm text-muted-foreground">
              {lastSuccessAt ? t('connection.lastSuccess', { time: format.dateTime(new Date(lastSuccessAt), { timeStyle: 'short' }) }) : t('connection.never')}
            </p>
          </div>
        </div>
        <ul className="space-y-1 text-sm">
          <li>{ts('summary.pending', { count: (summary?.pending ?? 0) + (summary?.held ?? 0) })}</li>
          <li className={cn((summary?.failed ?? 0) > 0 && 'font-semibold')}>{ts('summary.failed', { count: summary?.failed ?? 0 })}</li>
        </ul>
        {head ? (
          <StatusPill tone={headOfficeTone[head.headOffice]} className="whitespace-normal text-start leading-tight">{t(`headOffice.${head.headOffice}`)}</StatusPill>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" size="sm" loading={checking} onClick={() => void checkNow()} className="flex-1">
            <RefreshCw aria-hidden="true" className="size-4" />{t('chip.checkNow')}
          </Button>
          <Link href="/sync/outbox" onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'flex-1')}>
            {t('chip.openOutbox')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

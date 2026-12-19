'use client';

import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { isMessageKey, messageValues, safeLink, type NotificationSeverity } from '../lib/notification-view';
import type { NotificationRow } from './notification-client';

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, critical: AlertOctagon } as const;
const TONES = { info: 'text-sky-600 dark:text-sky-400', success: 'text-emerald-600 dark:text-emerald-400', warning: 'text-amber-600 dark:text-amber-400', critical: 'text-red-600 dark:text-red-400' } as const;

/** Title and body in the reader's language; an unknown key shows a generic text instead of the raw key. */
export function useNotificationText() {
  const t = useTranslations();
  const locale = useLocale();
  return (n: Pick<NotificationRow, 'titleKey' | 'bodyKey' | 'params'>) => {
    const values = messageValues(n.params, locale);
    const render = (key: string, fallback: string) => {
      if (!isMessageKey(key) || !t.has(key as never)) return t(fallback as never);
      try { return t(key as never, values as never); } catch { return t(fallback as never); }
    };
    return { title: render(n.titleKey, 'notifications.unknownTitle'), body: render(n.bodyKey, 'notifications.unknownBody') };
  };
}

export function NotificationItem({ n, onOpen, compact = false }: { n: NotificationRow; onOpen?: (n: NotificationRow) => void; compact?: boolean }) {
  const t = useTranslations('notifications');
  const format = useFormatter();
  const text = useNotificationText()(n);
  const link = safeLink(n.link);
  const severity = (n.severity in ICONS ? n.severity : 'info') as NotificationSeverity;
  const Icon = ICONS[severity];
  const when = format.relativeTime(new Date(n.createdAt));
  const inner = (
    <>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', TONES[severity])} />
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span className={cn('min-w-0 flex-1 break-words text-base', n.read ? 'font-medium' : 'font-semibold')}>{text.title}</span>
          {!n.read ? <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" role="img" aria-label={t('unread')} /> : null}
        </span>
        <span className={cn('block break-words text-sm text-muted-foreground', compact && 'line-clamp-2')}>{text.body}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          <span className="sr-only">{t(`severity.${severity}`)}. </span>
          <time dateTime={n.createdAt}>{when}</time>
        </span>
      </span>
    </>
  );
  const cls = 'flex min-h-11 w-full items-start gap-3 rounded-md px-3 py-3 text-start hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return link
    ? <Link href={link as never} onClick={() => onOpen?.(n)} className={cls}>{inner}</Link>
    : <button type="button" onClick={() => onOpen?.(n)} className={cls}>{inner}</button>;
}

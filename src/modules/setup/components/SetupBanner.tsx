import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants, ProgressBar } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import type { SetupStatus } from '../lib/steps';

/** Shown on the admin and manager dashboard until every setup step is done. */
export async function SetupBanner({ status }: { status: SetupStatus }) {
  const t = await getTranslations('setup');
  return (
    <section aria-labelledby="setup-banner-title" className="flex flex-col gap-3 rounded-xl border border-primary bg-card p-4 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1">
        <h2 id="setup-banner-title" className="text-lg font-semibold">{t('banner.title')}</h2>
        <p className="text-muted-foreground">{status.next ? t('banner.next', { step: t(`steps.${status.next}.title` as never) }) : t('banner.body')}</p>
        <ProgressBar className="mt-2 max-w-md" value={status.doneCount} max={status.total} label={t('progressLabel')} />
        <p className="mt-1 text-sm text-muted-foreground">{t('progress', { done: status.doneCount, total: status.total })}</p>
      </div>
      <Link href="/setup-assistant" className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'w-full md:w-auto')}>
        {t('banner.open')}<ArrowRight className="size-5 rtl:rotate-180" aria-hidden="true" />
      </Link>
    </section>
  );
}

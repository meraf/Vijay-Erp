import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/Skeleton';

/** Shown inside the shell while a page loads: header, then a grid of cards. */
export default function AppLoading() {
  const t = useTranslations('shell');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-8 w-48 max-w-full" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32 md:col-span-2 xl:col-span-1" />
        <Skeleton className="h-32 hidden xl:block" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

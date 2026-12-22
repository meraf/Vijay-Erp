import { ShieldOff } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { buttonVariants } from '@/components/ui/button-variants';
import { landingPath } from '../server/landing';
import type { SessionUser } from '../lib/types';

/** Shown by a protected server page instead of its content when the signed-in user lacks the permission. */
export async function ForbiddenView({ user }: { user: SessionUser }) {
  const t = await getTranslations('auth.forbidden');
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4 py-10 text-center">
      <div className="flex flex-col items-center gap-3">
        <ShieldOff className="size-12 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-balance text-2xl font-bold">{t('title')}</h1>
        <p className="text-balance text-muted-foreground">{t('description')}</p>
        <Link href={landingPath(user)} className={buttonVariants({ size: 'md' })}>
          {t('back')}
        </Link>
      </div>
    </main>
  );
}

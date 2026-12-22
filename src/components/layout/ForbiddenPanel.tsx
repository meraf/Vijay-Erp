import { ShieldOff } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button-variants';
import { EmptyState } from '@/components/ui/EmptyState';
import { Link } from '@/i18n/navigation';
import type { SessionUser } from '@/modules/auth/lib/types';
import { landingPath } from '@/modules/auth/server/landing';

/** In-shell 403: a signed-in user opened a page their role does not include. Pages render it instead of loading data. */
export async function ForbiddenPanel({ user }: { user: SessionUser }) {
  const t = await getTranslations('auth.forbidden');
  return (
    <div className="mx-auto max-w-xl py-8">
      <EmptyState
        as="h2"
        icon={<ShieldOff />}
        title={t('title')}
        description={t('description')}
        action={<Link href={landingPath(user)} className={buttonVariants({ size: 'md' })}>{t('back')}</Link>}
      />
    </div>
  );
}

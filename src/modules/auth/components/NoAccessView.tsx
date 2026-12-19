import { UserX } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { SignOutButton } from './SignOutButton';

/** A signed-in user whose roles give no page to start from yet. */
export async function NoAccessView() {
  const t = await getTranslations('auth.noAccess');
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4 py-10 text-center">
      <div className="flex flex-col items-center gap-3">
        <UserX className="size-12 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-balance text-2xl font-bold">{t('title')}</h1>
        <p className="text-balance text-muted-foreground">{t('description')}</p>
        <SignOutButton />
      </div>
    </main>
  );
}

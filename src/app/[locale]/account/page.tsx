import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { buttonVariants } from '@/components/ui/button-variants';
import { AuthShell } from '@/modules/auth/components/AuthShell';
import { SignOutButton } from '@/modules/auth/components/SignOutButton';
import { pageAccess } from '@/modules/auth/server/guard';

export const dynamic = 'force-dynamic';

/** Open to every signed-in user: who they are, the roles they hold, change password, sign out. */
export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { user } = await pageAccess({ locale, path: '/account' });
  const [t, roles] = await Promise.all([getTranslations('auth.account'), getTranslations('roles')]);
  const roleName = (key: string) => (roles.has(`${key}.name` as never) ? roles(`${key}.name` as never) : key);
  return (
    <AuthShell locale={locale} switchHref="/account" title={t('title')} description={t('description')}>
      <div className="flex flex-col gap-5">
        <dl className="grid gap-3">
          <div>
            <dt className="text-sm text-muted-foreground">{t('name')}</dt>
            <dd className="break-words text-base font-semibold">{user.fullName}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('username')}</dt>
            <dd className="break-all text-base font-semibold">{user.username}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('roles')}</dt>
            <dd>
              {user.roles.length === 0 ? (
                <span className="text-base">{t('noRoles')}</span>
              ) : (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {user.roles.map((key) => (
                    <li key={key} className="rounded-full border border-border bg-muted px-3 py-1 text-sm font-medium">
                      {roleName(key)}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/change-password" className={buttonVariants({ variant: 'secondary', size: 'md' })}>
            {t('changePassword')}
          </Link>
          <SignOutButton />
        </div>
      </div>
    </AuthShell>
  );
}

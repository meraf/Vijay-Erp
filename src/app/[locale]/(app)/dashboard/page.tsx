import { hasLocale } from 'next-intl';
import { getTimeZone, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { visibleNav } from '@/components/layout/nav-logic';
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/components/ui';
import { dashboardEntries } from '@/generated/dashboard.gen';
import { navEntries } from '@/generated/nav.gen';
import { routing } from '@/i18n/routing';
import type { Locale } from '@/modules/print/lib/types';
import { toClientUser } from '@/modules/auth/lib/client-user';
import { landingFor } from '@/modules/auth/lib/roles';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { db } from '@/db/client';
import { loadSetupStatus } from '@/modules/setup/server';
import { showsSetupBanner } from '@/modules/setup/lib/steps';
import { SetupBanner } from '@/modules/setup/components/SetupBanner';
import { GettingStarted } from '@/modules/dashboard/components/GettingStarted';
import { composeWidgets } from '@/modules/dashboard/lib/compose';
import { gettingStarted, WIDGET_SPAN } from '@/modules/dashboard/lib/getting-started';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

/** Role-aware home: the widgets this user may see (registered by later modules), else a real getting-started list. */
export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/dashboard', permission: 'dashboard.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const { user } = access;

  const [t, all, roles, timeZone] = await Promise.all([getTranslations('dashboard'), getTranslations(), getTranslations('roles'), getTimeZone()]);
  const ctx = { locale: locale as Locale, timeZone, userId: user.id, can: (permission: string) => can(user, permission) };

  const sorted = [...dashboardEntries].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const granted = new Set(sorted.filter((w) => can(user, w.permission)).map((w) => w.permission));
  const widgets = composeWidgets(sorted, granted, { order: sorted.map((w) => w.id), hidden: [] });
  const loaded = await Promise.all(
    widgets.map(async (widget) => {
      try {
        return { widget, data: await widget.load(ctx), failed: false as const };
      } catch (error) {
        console.error(`dashboard widget ${widget.id} failed`, error);
        return { widget, data: null, failed: true as const };
      }
    }),
  );

  // Admin and manager see the setup banner until every step is done; a failed lookup never blocks the dashboard.
  const setup = can(user, 'settings.view') && (user.roles.includes('admin') || user.roles.includes('manager'))
    ? await loadSetupStatus(db).catch((error) => { console.error('setup status failed', error); return null; })
    : null;

  const client = toClientUser(user);
  const steps = gettingStarted(visibleNav(navEntries, client), landingFor({ roles: user.roles, permissions: user.permissions }));
  const roleKey = user.roles[0];
  const roleLabel = roleKey && roles.has(`${roleKey}.name` as never) ? roles(`${roleKey}.name` as never) : '';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('welcome', { name: user.fullName })} />
      {setup && showsSetupBanner(user.roles, setup) ? <SetupBanner status={setup} /> : null}
      {loaded.length === 0 ? (
        <GettingStarted steps={steps} roleLabel={roleLabel} />
      ) : (
        <section aria-label={t('widgetsLabel')} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {loaded.map(({ widget, data, failed }) => (
            <Card key={widget.id} className={cn('min-w-0', WIDGET_SPAN[widget.size])}>
              <CardHeader><CardTitle as="h2">{all(widget.titleKey as never)}</CardTitle></CardHeader>
              <CardContent>{failed ? <p role="alert" className="text-danger">{t('widgetError')}</p> : widget.render(data as never, ctx)}</CardContent>
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}

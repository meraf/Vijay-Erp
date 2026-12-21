'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import { navEntries } from '@/generated/nav.gen';
import { usePathname } from '@/i18n/navigation';
import { locales } from '@/i18n/routing';
import { useSessionUser } from '@/modules/auth/client';
import { OutboxSync } from '@/modules/offline/components/outbox-sync';
import { BottomBar, MobileDrawer } from './MobileNav';
import { RouteAnnouncer } from './RouteAnnouncer';
import { ShellBanners } from './ShellBanners';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { activeHref, breadcrumbFor, groupNav, quickBar, stripLocale, visibleNav } from './nav-logic';

/**
 * The signed-in frame: sidebar (desktop), drawer + bottom quick-bar (phones/tablets), top bar. Navigation shows only
 * what the user's permissions allow; every page and route still checks on the server.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('shell');
  const t2 = useTranslations();
  useLocale();
  const user = useSessionUser();
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);

  const view = useMemo(() => {
    const visible = user ? visibleNav(navEntries, user) : [];
    const path = stripLocale(pathname, locales);
    return {
      sections: groupNav(visible),
      bar: user ? quickBar(visible, user.roles) : [],
      active: activeHref(path, visible),
      crumb: breadcrumbFor(path, visible),
    };
  }, [user, pathname]);

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      <OutboxSync />
      <a href="#main" className="sr-only z-50 rounded bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2">{t('skipToContent')}</a>
      <Sidebar sections={view.sections} active={view.active} />
      <MobileDrawer sections={view.sections} active={view.active} open={drawer} onOpenChange={setDrawer} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar crumb={view.crumb} onOpenMenu={() => setDrawer(true)} />
        <ShellBanners />
        <RouteAnnouncer label={view.crumb ? t2(view.crumb.item.labelKey as never) : t('productName')} />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-3 pb-24 pt-5 focus:outline-none sm:px-6 lg:px-8 lg:pb-10 lg:pt-7">
          {children}
        </main>
      </div>
      <BottomBar items={view.bar} active={view.active} onMore={() => setDrawer(true)} />
    </div>
  );
}

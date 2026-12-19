'use client';

import { useTranslations } from 'next-intl';
import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ui';
import { headerEntries } from '@/generated/header.gen';
import { Link } from '@/i18n/navigation';
import type { NavGroup, NavItem } from '@/lib/registry-types';
import { DrawerButton } from './MobileNav';
import { ShellLanguageSwitcher } from './ShellLanguageSwitcher';
import { UserMenu } from './UserMenu';

const widgets = [...headerEntries].sort((a, b) => a.order - b.order);

/** Top bar: menu button (phones/tablets), breadcrumb, header widgets, language, theme, user menu. */
export function TopBar({ crumb, onOpenMenu }: { crumb: { group: NavGroup; item: NavItem } | null; onOpenMenu: () => void }) {
  const t = useTranslations();
  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur sm:px-4">
      <DrawerButton onClick={onOpenMenu} />
      <nav aria-label={t('ui.breadcrumb.label')} className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <li className="hidden shrink-0 sm:block">
            <Link href="/" className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('nav.home')}</Link>
          </li>
          {crumb ? (
            <Fragment>
              <li aria-hidden="true" className="hidden sm:block"><ChevronRight className="size-4 rtl:rotate-180" /></li>
              <li className="hidden shrink-0 sm:block">{t(`nav.groups.${crumb.group}`)}</li>
              <li aria-hidden="true" className="hidden sm:block"><ChevronRight className="size-4 rtl:rotate-180" /></li>
              <li aria-current="page" className="min-w-0 truncate text-base font-semibold text-foreground">{t(crumb.item.labelKey as never)}</li>
            </Fragment>
          ) : null}
        </ol>
      </nav>
      <div className="flex shrink-0 items-center gap-1">
        {widgets.map(({ id, Component }) => (
          <Component key={id} />
        ))}
        <ShellLanguageSwitcher variant="icon" />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}

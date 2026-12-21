'use client';

import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { IconButton, Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { NavIcon } from './icon';
import { NavList } from './NavList';
import { SidebarStatus } from './SidebarStatus';
import type { NavSection } from './nav-logic';
import type { NavItem } from '@/lib/registry-types';

/** Drawer with the full menu, opened from the top bar or the bar's "More" button (phones and tablets). */
export function MobileDrawer({ sections, active, open, onOpenChange }: { sections: NavSection[]; active: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('layout');
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="border-sidebar-active bg-sidebar text-sidebar-foreground lg:hidden">
        <SheetHeader className="border-sidebar-active">
          <SheetTitle className="text-white">{t('brand')}</SheetTitle>
          <SheetDescription className="sr-only">{t('mainNav')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <nav aria-label={t('mainNav')}>
            <NavList sections={sections} active={active} onNavigate={() => onOpenChange(false)} />
          </nav>
          <div className="mt-6"><SidebarStatus /></div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

export function DrawerButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('layout');
  return <IconButton className="lg:hidden" label={t('openMenu')} icon={<Menu className="size-5" aria-hidden="true" />} onClick={onClick} />;
}

/** Phone bottom bar: the role's top destinations plus "More" (opens the drawer). Hidden from lg up. */
export function BottomBar({ items, active, onMore }: { items: NavItem[]; active: string | null; onMore: () => void }) {
  const t = useTranslations();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const cell = 'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
  return (
    <nav aria-label={t('layout.quickBar')} data-ready={mounted} className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="flex">
        {items.map((i) => (
          <li key={i.id} className="flex min-w-0 flex-1">
            <Link href={i.href} aria-current={i.href === active ? 'page' : undefined} className={cn(cell, i.href === active ? 'text-primary' : 'text-muted-foreground')}>
              <NavIcon name={i.icon} />
              <span className="w-full truncate text-center">{t(i.labelKey as never)}</span>
            </Link>
          </li>
        ))}
        <li className="flex min-w-0 flex-1">
          <button type="button" onClick={onMore} className={cn(cell, 'text-muted-foreground')}>
            <Menu aria-hidden="true" className="size-5" />
            <span className="w-full truncate text-center">{t('layout.more')}</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

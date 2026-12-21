'use client';

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { NavList } from './NavList';
import { SidebarStatus } from './SidebarStatus';
import { COLLAPSE_KEY, parseCollapsed, type NavSection } from './nav-logic';

const BRAND_MARK = 'V';
const PRODUCT_NAME = 'Vijay ERP';

/** The orange "V" mark and the product name (Figma "Logo"). */
export function BrandMark({ collapsed = false }: { collapsed?: boolean }) {
  const t = useTranslations('layout');
  return (
    <Link href="/" className="flex min-w-0 items-center gap-3 rounded-md px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={t('brand')}>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-primary text-xl font-bold text-white">{BRAND_MARK}</span>
      {collapsed ? null : (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-base font-bold text-white">{PRODUCT_NAME}</span>
          <span className="truncate text-[11px] text-sidebar-foreground">{t('tagline')}</span>
        </span>
      )}
    </Link>
  );
}

/** Desktop sidebar (lg and up). The collapsed state is remembered on this device. */
export function Sidebar({ sections, active }: { sections: NavSection[]; active: string | null }) {
  const t = useTranslations('layout');
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(parseCollapsed(window.localStorage.getItem(COLLAPSE_KEY)));
    } catch {
      /* storage blocked: stay expanded */
    }
  }, []);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  return (
    <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col gap-6 bg-sidebar px-4 py-6 lg:flex', collapsed ? 'w-[5rem]' : 'w-[15.5rem]')}>
      <div className={cn('flex items-center', collapsed ? 'justify-center' : 'justify-between')}>
        <BrandMark collapsed={collapsed} />
      </div>
      <nav aria-label={t('mainNav')} className="-mx-1 flex-1 overflow-y-auto px-1 [scrollbar-width:thin]">
        <NavList sections={sections} active={active} collapsed={collapsed} />
      </nav>
      {collapsed ? null : <SidebarStatus />}
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
        title={collapsed ? t('expandSidebar') : t('collapseSidebar')}
        onClick={toggle}
        className="flex min-h-9 items-center justify-center rounded-md text-sidebar-foreground hover:bg-sidebar-active/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {collapsed ? <PanelLeftOpen className="size-5" aria-hidden="true" /> : <PanelLeftClose className="size-5" aria-hidden="true" />}
      </button>
    </aside>
  );
}

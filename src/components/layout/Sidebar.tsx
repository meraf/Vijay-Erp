'use client';

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { NavList } from './NavList';
import { COLLAPSE_KEY, parseCollapsed, type NavSection } from './nav-logic';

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
    <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-border bg-card lg:flex', collapsed ? 'w-[4.5rem]' : 'w-64')}>
      <div className={cn('flex min-h-16 items-center gap-2 border-b border-border px-3', collapsed ? 'justify-center' : 'justify-between')}>
        {collapsed ? null : <span className="min-w-0 break-words text-lg font-bold">{t('brand')}</span>}
        <IconButton
          label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
          icon={collapsed ? <PanelLeftOpen className="size-5" aria-hidden="true" /> : <PanelLeftClose className="size-5" aria-hidden="true" />}
          variant="ghost"
          aria-expanded={!collapsed}
          onClick={toggle}
        />
      </div>
      <nav aria-label={t('mainNav')} className="flex-1 overflow-y-auto p-2">
        <NavList sections={sections} active={active} collapsed={collapsed} />
      </nav>
    </aside>
  );
}

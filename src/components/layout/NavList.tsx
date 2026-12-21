'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { NavIcon } from './icon';
import type { NavSection } from './nav-logic';

export interface NavListProps {
  sections: NavSection[];
  active: string | null;
  collapsed?: boolean;
  onNavigate?: () => void;
}

/** Grouped navigation links on the dark sidebar. Collapsed mode shows icons only (the label stays as tooltip and accessible name). */
export function NavList({ sections, active, collapsed = false, onNavigate }: NavListProps) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-5">
      {sections.map((s) => (
        <section key={s.group} aria-labelledby={`nav-group-${s.group}`} className="flex flex-col gap-1">
          <h2 id={`nav-group-${s.group}`} className={cn('px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted', collapsed && 'sr-only')}>
            {t(`nav.groups.${s.group}`)}
          </h2>
          <ul className="flex flex-col gap-0.5">
            {s.items.map((i) => {
              const label = t(i.labelKey as never);
              const current = i.href === active;
              return (
                <li key={i.id}>
                  <Link
                    href={i.href}
                    onClick={onNavigate}
                    title={collapsed ? label : undefined}
                    aria-label={collapsed ? label : undefined}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'flex min-h-10 items-center gap-3 rounded-md px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      collapsed && 'justify-center px-0',
                      current ? 'bg-sidebar-active font-semibold text-white' : 'font-medium text-sidebar-foreground hover:bg-sidebar-active/60 hover:text-white',
                    )}
                  >
                    <NavIcon name={i.icon} className={cn('size-5 shrink-0', current && 'text-primary')} />
                    {collapsed ? null : <span className="min-w-0 break-words">{label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

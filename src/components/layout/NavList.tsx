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

/** Grouped navigation links. Collapsed mode shows icons only (the label stays as tooltip and accessible name). */
export function NavList({ sections, active, collapsed = false, onNavigate }: NavListProps) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-4">
      {sections.map((s) => (
        <section key={s.group} aria-labelledby={`nav-group-${s.group}`} className="flex flex-col gap-1">
          <h2 id={`nav-group-${s.group}`} className={cn('px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground', collapsed && 'sr-only')}>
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
                      'flex min-h-touch items-center gap-3 rounded-md px-3 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      collapsed && 'justify-center px-0',
                      current ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted',
                    )}
                  >
                    <NavIcon name={i.icon} />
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

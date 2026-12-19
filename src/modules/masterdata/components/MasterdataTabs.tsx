'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useCan } from '@/modules/auth/client/AuthProvider';

/** Section switcher of the master data screens. Import needs `masterdata.manage`; the pages check it again. */
export function MasterdataTabs() {
  const t = useTranslations('masterdata.nav');
  const path = usePathname();
  const canManage = useCan('masterdata.manage');
  const tabs = [
    { href: '/masterdata/items', label: t('items') },
    { href: '/masterdata/categories', label: t('categories') },
    { href: '/masterdata/parties', label: t('parties') },
    { href: '/masterdata/units', label: t('units') },
    ...(canManage ? [{ href: '/masterdata/import', label: t('import') }] : []),
  ];
  return (
    <nav aria-label={t('label')} className="-mx-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:thin]">
      <ul className="flex gap-1">
        {tabs.map((tab) => {
          const active = path === tab.href || path.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href} className="shrink-0">
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn('-mb-px inline-flex min-h-touch items-center border-b-2 px-4 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

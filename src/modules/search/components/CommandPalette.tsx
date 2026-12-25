'use client';

import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/Dialog';
import { visibleNav } from '@/components/layout/nav-logic';
import { navEntries } from '@/generated/nav.gen';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { allowedActions, matchCommands } from '../lib/commands';

interface Row { id: string; group: string; heading: string; title: string; subtitle?: string; run: () => void }
interface Found { hits: { id: string; group: string; title: string; subtitle?: string; href: string }[]; failed: number }

export function CommandPalette() {
  const t = useTranslations();
  const locale = useLocale();
  const user = useSessionUser();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    if (!open) { setText(''); setQ(''); setActive(0); }
  }, [open]);
  useEffect(() => {
    document.getElementById(`cmd-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const found = useQuery({
    queryKey: ['search', user?.id, locale, q],
    enabled: open && q.length >= 2,
    networkMode: 'always',
    queryFn: ({ signal }) => apiFetch<Found>(`/api/search?${new URLSearchParams({ q, locale })}`, { signal }),
  });
  if (!user) return null;

  const go = (href: string) => () => router.push(href);
  const command = (group: string, id: string, title: string, run: () => void) => ({ id: `${group}-${id}`, group, heading: t(`search.groups.${group}` as never), title, keywords: [id], run });
  const commands = [
    ...allowedActions(user).map((a) => command('actions', a.id, t(a.labelKey as never), go(a.href))),
    ...visibleNav(navEntries, user).map((n) => command('pages', n.id, t(n.labelKey as never), go(n.href))),
    ...routing.locales.filter((l) => l !== locale).map((l) => command('language', l, t(`search.languages.${l}` as never), () => router.replace(pathname, { locale: l }))),
    ...(['light', 'dark', 'system'] as const).map((theme) =>
      command('theme', theme, t(`search.theme.${theme}` as never), () => {
        document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
        window.dispatchEvent(new Event('theme-change'));
      })),
  ];
  const records: Row[] = (q === text.trim() ? found.data?.hits ?? [] : []).map((h) => ({ ...h, id: `${h.group}-${h.id}`, heading: t(h.group as never), run: go(h.href) }));
  const matched: Row[] = [...matchCommands(commands, text), ...records];
  // Keep each group together, in order of its best match, so arrow keys follow what is on screen.
  const groups = [...new Set(matched.map((r) => r.group))];
  const list = groups.flatMap((g) => matched.filter((r) => r.group === g));
  const choose = (row?: Row) => {
    if (!row) return;
    setOpen(false);
    row.run();
  };
  const searching = text.trim().length >= 2 && (q !== text.trim() || found.isFetching);
  const status = searching ? t('search.searching')
    : found.isError ? t('search.unavailable')
    : found.data?.failed ? t('search.partial')
    : list.length === 0 ? t('search.noResults') : '';

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('search.open')} title={`${t('search.open')} (Ctrl/⌘ K)`}
        className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Search className="size-5" aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="w-full max-w-xl self-start p-0" hideClose>
          <DialogTitle className="sr-only">{t('search.title')}</DialogTitle>
          <input autoFocus value={text} maxLength={80} placeholder={t('search.placeholder')} aria-label={t('search.title')}
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={list.length ? `cmd-${active}` : undefined}
            className="min-h-14 w-full border-b border-border bg-transparent px-4 text-base outline-none"
            onChange={(e) => { setText(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (list.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                choose(list[active]);
              }
            }} />
          <div id="cmd-list" role="listbox" aria-label={t('search.title')} className="max-h-[60dvh] overflow-y-auto p-2">
            {list.map((row, i) => (
              <div key={row.id} role="presentation">
                {row.group !== list[i - 1]?.group ? <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{row.heading}</p> : null}
                <button type="button" id={`cmd-${i}`} role="option" aria-selected={i === active} tabIndex={-1}
                  onMouseMove={() => setActive(i)} onClick={() => choose(row)}
                  className={`flex min-h-11 w-full flex-col justify-center rounded-lg px-3 py-1 text-start break-words ${i === active ? 'bg-muted' : ''}`}>
                  <span>{row.title}</span>
                  {row.subtitle ? <span className="text-xs text-muted-foreground">{row.subtitle}</span> : null}
                </button>
              </div>
            ))}
          </div>
          <p role="status" className="px-4 pb-3 text-sm text-muted-foreground empty:hidden">{status}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

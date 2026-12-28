'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { SearchInput } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { clientCan } from '@/modules/auth/lib/client-user';
import { tourRoles } from '../lib/tour';
import { searchTopics, visibleTopics } from '../lib/topics';

interface Entry { id: string; title: string; body: string }

/** Searchable guides for this person's work. `current` is the topic of the screen they came from: first and open. */
export function HelpList({ current }: { current?: string | null }) {
  const t = useTranslations('help');
  const tour = useTranslations('tour');
  const user = useSessionUser();
  const [query, setQuery] = useState('');

  const roleGuides: Entry[] = tourRoles(user?.roles ?? []).map((r) => ({ id: `role-${r}`, title: tour(`roles.${r}.title`), body: tour(`roles.${r}.body`) }));
  const topics: Entry[] = visibleTopics((p) => clientCan(user, p)).map(({ id }) => ({ id, title: t(`topics.${id}.title` as never), body: t(`topics.${id}.body` as never) }));
  const here = topics.find((e) => e.id === current);
  const all = [...(here ? [here] : []), ...roleGuides, ...topics.filter((e) => e !== here)];
  const found = searchTopics(all, query);
  const searching = query.trim() !== '';

  return (
    <div className="flex flex-col gap-3 break-words">
      <SearchInput value={query} onValueChange={setQuery} label={t('search')} placeholder={t('search')} />
      {found.length === 0 ? <p role="status" className="py-4 text-muted-foreground">{t('noMatch')}</p> : found.map((e) => (
        <details key={`${e.id}-${searching}`} open={searching || e.id === (here?.id ?? 'start')} className="rounded-lg border border-border px-4">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">
            {e.title}
            {e.id === here?.id ? <span className="ms-2 text-xs font-normal text-muted-foreground">{t('thisScreen')}</span> : null}
          </summary>
          <ul className="space-y-2 pb-4 leading-relaxed">
            {e.body.split('\n').map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      ))}
    </div>
  );
}

'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Skeleton, PageHeader, SearchInput, Tabs, TabsContent, TabsList, TabsTrigger, toast, useConfirm } from '@/components/ui';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api/client';
import { allows, useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { GROUP_WRITE_PERMISSION, dirtyKeys, groupDefs, matchesSearch, sameValue, type SettingMeta, type SettingValues } from '../lib/registry';
import { fetchSettings, resetSettingsApi, saveSettingsApi, settingsKey } from './settings-client';
import { SettingControl, showsOwnLabel } from './SettingControl';
import { useUnsavedGuard } from './use-unsaved-guard';

/** Auto-generated settings screen: one tab per group, one control per registered setting. */
export function SettingsScreen({ metas }: { metas: SettingMeta[] }) {
  const t = useTranslations();
  const ts = useTranslations('settings');
  const confirm = useConfirm();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const user = useSessionUser();
  const canManage = allows(user, { permission: 'settings.manage' });
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<string | undefined>();
  // Deep links such as /settings?group=print (the setup assistant) open that tab once.
  useEffect(() => {
    const group = new URLSearchParams(window.location.search).get('group');
    if (group) setTab(group);
  }, []);
  const [draft, setDraft] = useState<SettingValues>({});
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  /** Settings, batch, weighbridge and inventory codes are translated in their own namespaces; the rest fall back to `errors.*`. */
  const failureText = (error: unknown) => {
    if (error instanceof ApiError) {
      for (const ns of ['settings', 'batches', 'weighbridge', 'inventory']) {
        const key = `${ns}.errors.${error.code}`;
        if (t.has(key as never)) return { message: t(key as never, error.params as never), detail: undefined as string | undefined };
      }
    }
    return errorText(error);
  };

  const query = useQuery({ queryKey: settingsKey, queryFn: fetchSettings });
  const saved = query.data?.values;
  const groups = useMemo(() => groupDefs(metas as never) as unknown as { group: string; defs: SettingMeta[] }[], [metas]);
  const current = (key: string) => (key in draft ? draft[key] : saved?.[key]);
  const dirty = saved ? dirtyKeys(saved, { ...saved, ...draft }) : [];
  const writable = (m: SettingMeta) => canManage && allows(user, { permission: GROUP_WRITE_PERMISSION[m.key.split('.')[0] ?? ''] });
  useUnsavedGuard(dirty.length > 0, { title: ts('guard.title'), description: ts('guard.body'), confirmLabel: ts('guard.leave') });

  const visibleGroups = groups
    .map((g) => ({ ...g, defs: g.defs.filter((d) => matchesSearch(search, t(d.labelKey as never), d.descriptionKey ? t(d.descriptionKey as never) : undefined)) }))
    .filter((g) => g.defs.length > 0);
  const active = visibleGroups.find((g) => g.group === tab) ?? visibleGroups[0];

  const apply = (next: SettingValues, changed: string[]) => {
    client.setQueryData(settingsKey, next);
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !changed.includes(k))));
    setBad(new Set());
  };
  async function run(work: () => Promise<{ values: SettingValues; versions: Record<string, number> }>, success: string, keys: string[]) {
    setBusy(true);
    try {
      const result = await work();
      apply(result, keys);
      client.setQueryData(settingsKey, { values: result.values, versions: result.versions });
      toast({ tone: 'success', title: success });
    } catch (error) {
      if (error instanceof ApiError && Array.isArray(error.params.keys)) setBad(new Set(error.params.keys as string[]));
      const text = failureText(error);
      toast({ tone: 'danger', title: text.message, description: text.detail });
    } finally { setBusy(false); }
  }
  const save = () => run(() => saveSettingsApi(Object.fromEntries(dirty.map((k) => [k, current(k)]))), ts('toast.saved'), dirty);
  const discard = () => { setDraft({}); setBad(new Set()); };
  async function resetOne(m: SettingMeta) {
    const ok = await confirm({ title: ts('reset.title'), description: ts('reset.body', { name: t(m.labelKey as never) }), confirmLabel: ts('reset.confirm'), tone: 'danger' });
    if (ok) await run(() => resetSettingsApi([m.key]), ts('toast.reset'), [m.key]);
  }

  if (query.isError) return <EmptyState title={errorText(query.error).message} />;
  if (!saved) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>;

  return (
    <div className="flex flex-col gap-4 pb-24">
      <PageHeader title={ts('title')} description={ts('description')} />
      <SearchInput value={search} onValueChange={setSearch} placeholder={ts('search')} className="sm:max-w-md" />
      {!active ? <EmptyState title={ts('noMatch')} /> : (
        <Tabs value={active.group} onValueChange={setTab}>
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-auto">
            {visibleGroups.map((g) => (
              <TabsTrigger key={g.group} value={g.group} className="min-h-touch">
                {ts(`groups.${g.group}` as never)}
                {g.defs.some((d) => dirty.includes(d.key)) ? <span aria-label={ts('changed')} className="ms-1.5 size-2 rounded-full bg-accent" /> : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {visibleGroups.map((g) => (
            <TabsContent key={g.group} value={g.group} className="mt-4 flex flex-col gap-4">
              {g.defs.map((m) => {
                const id = `setting-${m.key.replace(/\./g, '-')}`;
                const isDirty = dirty.includes(m.key);
                const wide = ['batches.shifts', 'batches.custom_fields', 'print.copy_label_first', 'print.copy_label_second', 'print.header_text', 'print.footer_text', 'payroll.bank_templates'].includes(m.key);
                return (
                  <section key={m.key} className={cn('flex flex-col gap-3 rounded-xl border bg-card p-4', isDirty ? 'border-accent' : 'border-border', wide ? '' : 'sm:max-w-2xl')}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {showsOwnLabel(m) ? null : <label htmlFor={id} className="text-base font-semibold">{t(m.labelKey as never)}</label>}
                        {m.descriptionKey && !showsOwnLabel(m) ? <p className="text-sm text-muted-foreground">{t(m.descriptionKey as never)}</p> : null}
                      </div>
                      {writable(m) && !sameValue(current(m.key), m.default) ? (
                        <Button variant="ghost" size="sm" disabled={busy || dirty.length > 0} onClick={() => resetOne(m)}>
                          <RotateCcw aria-hidden className="size-4" />{ts('reset.action')}
                        </Button>
                      ) : null}
                    </div>
                    <SettingControl meta={m} id={id} value={current(m.key)} disabled={!writable(m) || busy} invalid={bad.has(m.key)}
                      onChange={(v) => setDraft((d) => ({ ...d, [m.key]: v }))} />
                    {showsOwnLabel(m) && m.descriptionKey ? <p className="-mt-2 text-sm text-muted-foreground">{t(m.descriptionKey as never)}</p> : null}
                    {bad.has(m.key) ? <p role="alert" className="text-sm text-danger">{ts('invalid')}</p> : null}
                  </section>
                );
              })}
            </TabsContent>
          ))}
        </Tabs>
      )}
      {dirty.length > 0 ? (
        <div role="region" aria-label={ts('bar.label')} className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card/95 px-4 py-3 backdrop-blur">
          <span className="text-sm font-medium">{ts('bar.count', { count: dirty.length })}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={discard} disabled={busy}><Undo2 aria-hidden className="size-5" />{ts('bar.discard')}</Button>
            <Button onClick={save} loading={busy}><Save aria-hidden className="size-5" />{ts('bar.save')}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

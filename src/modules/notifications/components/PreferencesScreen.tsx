'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, RotateCcw, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, PageHeader, Skeleton, Switch, toast, useConfirm } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { useOfflineMutation, type SavedResult } from '@/modules/offline/client';
import { preferencesBody, type PreferencesInput } from '../lib/preference-schema';
import { fetchPreferences, notificationKeys, type PreferencesView } from './notification-client';
import { desktopPermission, showDesktop, type DesktopState } from './use-desktop-notifications';

const toForm = (v: PreferencesView): PreferencesInput => ({
  mutedTypes: v.types.map((t) => t.titleKey).filter((k) => v.preferences.mutedTypes.includes(k))
    .concat(v.preferences.mutedTypes.filter((k) => !v.types.some((t) => t.titleKey === k)) as PreferencesInput['mutedTypes']),
  desktop: v.preferences.desktop,
  quietFrom: v.preferences.quietFrom ?? '',
  quietTo: v.preferences.quietTo ?? '',
});
const same = (a: PreferencesInput, b: PreferencesInput) =>
  a.desktop === b.desktop && a.quietFrom === b.quietFrom && a.quietTo === b.quietTo && [...a.mutedTypes].sort().join() === [...b.mutedTypes].sort().join();

export function PreferencesScreen() {
  const t = useTranslations('notifications');
  const errorText = useApiErrorText();
  const loaded = useQuery({ queryKey: notificationKeys.preferences, queryFn: fetchPreferences, retry: 1 });
  // The header loads the same query and can finish before this page hydrates; the server only drew the placeholder.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={t('preferences.title')} description={t('preferences.description')} />
      {mounted && loaded.data ? <PreferencesForm key={JSON.stringify([loaded.data.custom, loaded.data.preferences])} view={loaded.data} />
        : mounted && loaded.isError ? (
          <div role="alert" className="rounded-lg border border-border p-4">
            <p>{errorText(loaded.error).message}</p>
            <Button className="mt-3" variant="outline" onClick={() => loaded.refetch()}>{t('retry')}</Button>
          </div>
        ) : <div className="space-y-3"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>}
    </div>
  );
}

function PreferencesForm({ view }: { view: PreferencesView }) {
  const t = useTranslations('notifications');
  const user = useSessionUser();
  const errorText = useApiErrorText();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [form, setForm] = useState(() => toForm(view));
  const [saved, setSaved] = useState(() => toForm(view));
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<DesktopState>('default');
  useEffect(() => setPermission(desktopPermission()), []);

  const done = (result: SavedResult) => {
    toast({ tone: 'success', title: result.status === 'queued' ? t('preferences.savedOnDevice') : t('preferences.saved') });
    if (result.status === 'sent') void qc.invalidateQueries({ queryKey: notificationKeys.all });
  };
  const request = (method: 'PUT' | 'DELETE', body: unknown) => ({
    route: '/api/notifications/preferences', method, body,
    orderKey: `notification-preferences:${user?.id}`, entity: { type: 'notifications' }, label: t('preferences.outboxLabel'),
  });
  const save = useOfflineMutation<PreferencesInput>({ request: (values) => request('PUT', values), onSaved: (result, values) => { setSaved(values); done(result); } });
  const reset = useOfflineMutation<null>({ request: () => request('DELETE', {}), onSaved: done });
  const failure = save.error ?? reset.error;

  const patch = (next: Partial<PreferencesInput>) => { setError(null); setForm((f) => ({ ...f, ...next })); };
  const submit = () => {
    const parsed = preferencesBody.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'quiet_pair');
    save.mutate(parsed.data);
  };
  const toggleDesktop = async (on: boolean) => {
    if (!on) return patch({ desktop: false });
    if (permission === 'unsupported') return;
    const answer = permission === 'granted' ? permission : await Notification.requestPermission();
    setPermission(answer);
    if (answer === 'granted') patch({ desktop: true });
  };
  const restoreDefaults = async () => {
    if (await confirm({ title: t('preferences.resetTitle'), description: t('preferences.resetBody') })) reset.mutate(null);
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Card>
        <CardHeader><CardTitle as="h2">{t('preferences.typesTitle')}</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border">
          {view.types.length === 0 ? <p className="text-sm text-muted-foreground">{t('preferences.noTypes')}</p> : view.types.map((type) => (
            <Switch key={type.id} label={t(`types.${type.id}.label`)} description={t(`types.${type.id}.description`)}
              checked={!form.mutedTypes.includes(type.titleKey)}
              onCheckedChange={(on) => patch({ mutedTypes: on ? form.mutedTypes.filter((k) => k !== type.titleKey) : [...form.mutedTypes, type.titleKey] })} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2">{t('preferences.desktopTitle')}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Switch label={t('preferences.desktop')} description={t('preferences.desktopHint')} checked={form.desktop && permission !== 'unsupported'}
            disabled={permission === 'unsupported' || (permission === 'denied' && !form.desktop)} onCheckedChange={(on) => void toggleDesktop(on)} />
          {permission === 'unsupported' || permission === 'denied' ? <p role="status" className="text-sm font-medium text-danger">{t(`preferences.permission.${permission}`)}</p> : null}
          {form.desktop && permission === 'default' ? (
            <Button type="button" variant="outline" className="self-start" onClick={() => void toggleDesktop(true)}>{t('preferences.allowHere')}</Button>
          ) : null}
          {form.desktop && permission === 'granted' ? (
            <Button type="button" variant="outline" className="self-start" onClick={() => void showDesktop(t('preferences.testTitle'), t('preferences.testBody'), null, 'test')}>
              <BellRing aria-hidden="true" className="size-5" />{t('preferences.test')}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('preferences.quietTitle')}</CardTitle>
          <p className="text-sm text-muted-foreground">{t('preferences.quietHint', { zone: view.timeZone })}</p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('preferences.from')}><Input type="time" value={form.quietFrom} onChange={(e) => patch({ quietFrom: e.target.value })} /></FormField>
          <FormField label={t('preferences.to')} error={error ? `notifications.errors.${error}` : null}><Input type="time" value={form.quietTo} onChange={(e) => patch({ quietTo: e.target.value })} /></FormField>
        </CardContent>
      </Card>

      {failure ? <p role="alert" className="font-medium text-danger">{errorText(failure).message}</p> : null}
      <p className="text-sm text-muted-foreground">{view.custom ? t('preferences.custom') : t('preferences.plantDefaults')}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {view.custom ? (
          <Button type="button" variant="outline" loading={reset.isPending} onClick={() => void restoreDefaults()}><RotateCcw aria-hidden="true" className="size-5" />{t('preferences.reset')}</Button>
        ) : null}
        <Button type="submit" loading={save.isPending} disabled={same(form, saved)}><Save aria-hidden="true" className="size-5" />{t('preferences.save')}</Button>
      </div>
    </form>
  );
}

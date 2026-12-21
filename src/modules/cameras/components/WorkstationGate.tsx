'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { createStation, getStationId, listStations, setStationId, type Station } from '../client/station';

/** First visit on a device: name this workstation, or pick an existing one. Then renders the camera screen. */
export function WorkstationGate({ canConfigure, children }: { canConfigure: boolean; children: (stationId: string) => ReactNode }) {
  const t = useTranslations('cameras.workstation');
  const errorText = useApiErrorText();
  const [current, setCurrent] = useState<string | null>(null);
  const [stations, setStations] = useState<Station[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const stored = getStationId();
    setFailure(null);
    listStations().then(
      (list) => { if (stored && list.some((s) => s.id === stored)) setCurrent(stored); else setStations(list); },
      (e) => { if (stored && e instanceof ApiError && e.unreachable) setCurrent(stored); else setFailure(e); },
    );
  }, [tries]);

  const choose = (id: string) => { setStationId(id); setCurrent(id); };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setFailure(null);
    try { choose((await createStation(name.trim())).id); }
    catch (e) { setFailure(e); }
    finally { setBusy(false); }
  }

  if (current) return <>{children(current)}</>;
  const alert = failure ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{errorText(failure).message}</p> : null;
  if (!stations) {
    return failure
      ? <div className="mx-auto flex max-w-md flex-col gap-3">{alert}<Button className="min-h-11" onClick={() => setTries((n) => n + 1)}>{t('retry')}</Button></div>
      : <p role="status" className="p-4 text-center">{t('loading')}</p>;
  }
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-xl border border-border p-4 sm:p-6">
      <h2 className="break-words text-xl font-semibold">{t('title')}</h2>
      <p className="break-words text-sm">{canConfigure ? t('help') : stations.length ? t('pick') : t('askSupervisor')}</p>
      {alert}
      {stations.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t('existing')}>
          {stations.map((s) => (
            <li key={s.id}><Button variant="secondary" fullWidth className="h-auto min-h-11 whitespace-normal break-words py-2" onClick={() => choose(s.id)}>{s.name}</Button></li>
          ))}
        </ul>
      )}
      {canConfigure && (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor="workstation-name" className="text-sm font-medium">{t('name')}</label>
          <Input id="workstation-name" value={name} maxLength={80} required placeholder={t('placeholder')} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="min-h-11" loading={busy} disabled={!name.trim()}>{t('save')}</Button>
        </form>
      )}
    </section>
  );
}

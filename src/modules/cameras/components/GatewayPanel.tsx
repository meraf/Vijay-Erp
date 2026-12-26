'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { createGatewayClient, stillUrl, GatewayError, type GatewayCamera } from '@/adapters/gateway';
import { Button } from '@/components/ui/Button';
import { clientEnv } from '@/config/env';
import { apiFetch } from '@/lib/api/client';
import { readPairing, savePairing } from '@/modules/attendance/components/adms-gateway';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { useCameras } from '../client/store';
import { CAMERA_SLOTS, type CameraSlotKey } from '../lib/slots';

const PROBLEMS = ['gateway_offline', 'not_paired', 'origin_denied', 'invalid_url', 'needs_login', 'unreachable'];
const FIELD = 'mt-1 block min-h-11 w-full rounded-md border border-border bg-transparent px-2';
const BLANK = { url: '', username: '', password: '', name: '' };

/** Gateway status, pairing and "add camera by address". The token stays on this computer. */
export function GatewayPanel({ stationId }: { stationId: string }) {
  const t = useTranslations('gateway');
  const slotName = useTranslations('cameras.slots');
  const apiError = useApiErrorText();
  const cameras = useCameras();
  const [base, setBase] = useState('');
  const [token, setToken] = useState('');
  const [entry, setEntry] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [list, setList] = useState<GatewayCamera[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [shot, setShot] = useState(0);

  useEffect(() => {
    setToken(readPairing());
    apiFetch<{ gatewayUrl: string }>('/api/cameras/config').then(
      (c) => setBase(c.gatewayUrl || clientEnv.deviceGatewayUrl),
      () => setBase(clientEnv.deviceGatewayUrl),
    );
  }, []);
  const client = useMemo(() => (base && token ? createGatewayClient(base, token) : null), [base, token]);
  useEffect(() => {
    setList(null);
    setProblem(null);
    return client?.subscribe((next, error) => {
      setList(next);
      setProblem(next ? null : (error?.code ?? 'gateway_offline'));
    });
  }, [client, attempt]);

  const text = (e: unknown) => (e instanceof GatewayError ? t(`problems.${PROBLEMS.includes(e.code) ? e.code : 'gateway_offline'}`) : apiError(e).message);
  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    try { setMessage({ text: await work() }); }
    catch (e) { setMessage({ text: text(e), bad: true }); }
    finally { setBusy(false); }
  }
  const pair = (e: FormEvent) => {
    e.preventDefault();
    savePairing(entry.trim());
    setToken(entry.trim());
    setAttempt((n) => n + 1);
    setEntry('');
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const camera = await client!.probe(form);
      setList((old) => [...(old ?? []).filter((c) => c.id !== camera.id), camera]);
      setForm(BLANK);
      setShot((n) => n + 1);
      return t('added', { name: camera.name });
    });
  };
  const assign = (camera: GatewayCamera, slot: CameraSlotKey) => run(async () => {
    await apiFetch(`/api/stations/${stationId}/cameras/${slot}`, { method: 'PUT', mutationId: true,
      body: { sourceType: 'gateway', fingerprint: camera.fingerprint, displayName: camera.name.slice(0, 120), url: camera.streamUrl } });
    cameras?.reload();
    return t('assigned', { name: camera.name, slot: slotName(slot) });
  });
  const remove = (camera: GatewayCamera) => run(async () => {
    await client!.remove(camera.id);
    setList((old) => old?.filter((c) => c.id !== camera.id) ?? null);
    setRemoving(null);
    return t('removed', { name: camera.name });
  });
  const state = !token ? t('noToken') : problem ? t(`problems.${PROBLEMS.includes(problem) ? problem : 'gateway_offline'}`) : list ? t('online', { count: list.length }) : t('checking');

  return (
    <section className="space-y-3 rounded-lg border border-border p-3">
      <h2 className="font-medium">{t('title')}</h2>
      <p role="status" className={problem ? 'text-sm text-red-600' : 'text-sm'}>{state}</p>
      {base && <p className="break-all text-sm">{t('address', { url: base })}</p>}
      <form onSubmit={pair} className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1 text-sm">{t('token')}
          <input type="password" autoComplete="off" required value={entry} onChange={(e) => setEntry(e.target.value)} className={FIELD} />
        </label>
        <Button type="submit">{t(token ? 'pairAgain' : 'pair')}</Button>
        {token && <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{t('retry')}</Button>}
      </form>
      <p className="text-sm">{t('tokenHelp')}</p>
      {list && (
        <form onSubmit={add} className="grid gap-2 sm:grid-cols-2">
          <h3 className="font-medium sm:col-span-2">{t('add')}</h3>
          {(['url', 'name', 'username', 'password'] as const).map((key) => (
            <label key={key} className={key === 'url' ? 'text-sm sm:col-span-2' : 'text-sm'}>{t(`field.${key}`)}
              <input type={key === 'password' ? 'password' : 'text'} autoComplete="off" required={key === 'url'} maxLength={key === 'name' ? 120 : 500}
                placeholder={key === 'url' ? 'rtsp://192.168.1.20:554/stream1' : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={FIELD} />
            </label>
          ))}
          <Button type="submit" disabled={busy}>{t(busy ? 'testing' : 'test')}</Button>
        </form>
      )}
      {message && <p role={message.bad ? 'alert' : 'status'} className={message.bad ? 'text-sm text-red-600' : 'text-sm'}>{message.text}</p>}
      {list && list.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((c) => (
            <li key={c.id} className="space-y-2 rounded-md border border-border p-2">
              <p className="break-words font-medium">{c.name}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- still from the local gateway */}
              <img src={`${stillUrl(c.streamUrl)}&t=${shot}`} alt={t('preview', { name: c.name })} className="aspect-video w-full rounded-md bg-black object-contain" />
              <p className="text-sm">{t('useAs')}</p>
              <div className="grid grid-cols-2 gap-2">
                {CAMERA_SLOTS.map((s) => <Button key={s} variant="secondary" disabled={busy} onClick={() => assign(c, s)}>{slotName(s)}</Button>)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setShot((n) => n + 1)}>{t('refresh')}</Button>
                <Button variant="secondary" disabled={busy} onClick={() => (removing === c.id ? void remove(c) : setRemoving(c.id))}>{t(removing === c.id ? 'confirmRemove' : 'remove')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

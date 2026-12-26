'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api/client';
import { useCan } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { selectStation, useCameras } from '../client/store';
import { CAMERA_SLOTS, type CameraSlotKey } from '../lib/slots';
import { GatewayPanel } from './GatewayPanel';
import { SlotSettings } from './SlotSettings';
import { Video } from './Video';
import { WorkstationGate } from './WorkstationGate';

export function CamerasScreen() {
  const canConfigure = useCan('cameras.configure');
  return <WorkstationGate canConfigure={canConfigure}>{(id) => <div className="space-y-4"><Slots stationId={id} canConfigure={canConfigure} />{canConfigure && <GatewayPanel stationId={id} />}</div>}</WorkstationGate>;
}

function Slots({ stationId, canConfigure }: { stationId: string; canConfigure: boolean }) {
  const t = useTranslations('cameras');
  const errorText = useApiErrorText();
  const cameras = useCameras();
  const [shots, setShots] = useState<Partial<Record<CameraSlotKey, string>>>({});
  const [failure, setFailure] = useState<unknown>(null);
  useEffect(() => selectStation(stationId), [stationId]);
  useEffect(() => () => Object.values(shots).forEach((u) => URL.revokeObjectURL(u)), [shots]);
  if (cameras?.error) return <p role="alert" className="p-4">{errorText({ code: cameras.error }).message}</p>;
  if (!cameras?.ready || cameras.stationId !== stationId) return <p className="p-4">{t('setup.loading')}</p>;

  async function test() {
    const next: Partial<Record<CameraSlotKey, string>> = {};
    for (const r of await cameras!.captureAll()) next[r.slot] = 'blob' in r ? URL.createObjectURL(r.blob) : undefined;
    setShots(next);
  }
  async function clear(slot: CameraSlotKey) {
    try {
      await apiFetch(`/api/stations/${stationId}/cameras/${slot}`, { method: 'DELETE', mutationId: true });
      setFailure(null);
      cameras!.reload();
    } catch (e) { setFailure(e); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button onClick={test}>{t('setup.test')}</Button>
          <Button variant="secondary" onClick={() => cameras.reconnect()}>{t('setup.reconnect')}</Button>
        </div>
      </div>
      {!cameras.supported && <p role="alert">{t('setup.unsupported')}</p>}
      {cameras.permissionDenied && <p role="alert">{t('capture.missing.permission_denied')}</p>}
      {failure != null && <p role="alert" className="text-red-600">{errorText(failure).message}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {CAMERA_SLOTS.map((s) => (
          <section key={s} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-medium">{t(`slots.${s}`)}</h2>
              <span role="status" className="text-sm">{t(`states.${cameras.slots[s].state}`)}</span>
            </div>
            <Video stream={cameras.slots[s].stream} url={cameras.slots[s].url} label={t(`slots.${s}`)} />
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL, next/image cannot optimise it */}
            {shots[s] && <img src={shots[s]} alt={t('setup.shot')} className="w-full rounded-md" />}
            {canConfigure && cameras.slots[s].state !== 'unassigned' && <SlotSettings stationId={stationId} slot={s} stream={cameras.slots[s].stream} shot={shots[s]} onSaved={() => cameras.reload()} />}
            {canConfigure && cameras.slots[s].state !== 'unassigned' && <Button variant="secondary" onClick={() => clear(s)}>{t('setup.clear')}</Button>}
          </section>
        ))}
      </div>
      {canConfigure && cameras.unknown.map((c, i) => (
        <Button key={c.fingerprint} variant="secondary" className="h-auto min-h-11 whitespace-normal" onClick={() => cameras.assign(c.fingerprint)}>
          {t('setup.assign', { name: c.label || String(i + 1) })}
        </Button>
      ))}
    </div>
  );
}

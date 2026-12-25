'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useCameraManager } from '@/modules/cameras/client/use-camera-manager';
import { WorkstationGate } from '@/modules/cameras/components/WorkstationGate';
import { readCapture } from '@/modules/ocr/client';
import type { MatchResult, OnSiteEntry } from '../lib/match';

/** Finds the returning vehicle by plate, from a camera or typed; the on-site list is the fallback. */
export function DepartureMatch() {
  const t = useTranslations('weighbridge');
  const [plate, setPlate] = useState('');
  const found = useQuery({ queryKey: ['weighbridge', 'match', plate], queryFn: () => apiFetch<MatchResult>('/api/weighbridge/match', { query: { plate: plate || undefined } }) });
  const data = found.data;
  const hits = data?.match ? [data.match] : (data?.candidates ?? []);
  const row = (v: OnSiteEntry, strong: boolean) => (
    <li key={v.id}>
      <Link href={`/weighbridge/gate/${v.id}?pass=departure`} className={`flex min-h-11 items-center justify-between gap-2 rounded-md border p-2 ${strong ? 'border-2 border-primary font-bold' : 'border-border'}`}>
        <span>{v.plateFront ?? v.plateRear}</span><span>{v.reportNo}</span>
      </Link>
    </li>
  );
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-2">
      <h2 className="text-lg font-bold">{t('steps.departure')}</h2>
      <label>{t('console.plate')}<input className="min-h-11 w-full rounded-md border bg-transparent px-3" value={plate} maxLength={32} onChange={(e) => setPlate(e.target.value)} /></label>
      <WorkstationGate canConfigure={false}>{(stationId) => <ReadPlate stationId={stationId} onPlate={setPlate} />}</WorkstationGate>
      {found.isError && <p role="alert">{t('console.failed')}</p>}
      {plate && data && <p role="status">{t(`match.${data.kind}`, { report: data.match?.reportNo ?? '' })}</p>}
      {plate && hits.length > 0 && <ul className="space-y-1">{hits.map((v) => row(v, true))}</ul>}
      {!!data?.picklist.length && (
        <>
          <p className="font-medium">{t('actions.pickVehicle')}</p>
          <ul className="space-y-1">{data.picklist.map((v) => row(v, false))}</ul>
        </>
      )}
    </section>
  );
}

function ReadPlate({ stationId, onPlate }: { stationId: string; onPlate: (plate: string) => void }) {
  const t = useTranslations('weighbridge');
  const cameras = useCameraManager(stationId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function read() {
    setBusy(true);
    setFailed(false);
    let value = '';
    try {
      for (const shot of await cameras.captureAll()) {
        if (value || !('blob' in shot) || (shot.slot !== 'front' && shot.slot !== 'rear')) continue;
        const result = await readCapture(shot.blob, 'plate');
        value = result.normalizedValue ?? result.rawText;
      }
    } catch { /* reported below */ }
    if (value) onPlate(value);
    setFailed(!value);
    setBusy(false);
  }
  return (
    <>
      <button type="button" className="min-h-11 rounded-md border px-4 font-semibold disabled:opacity-50" disabled={busy || !cameras.ready} onClick={() => void read()}>{busy ? t('console.reading') : t('console.readPlate')}</button>
      {failed && <p role="alert">{t('console.failed')}</p>}
    </>
  );
}

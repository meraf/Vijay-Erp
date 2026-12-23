'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCameraManager } from '@/modules/cameras/client/use-camera-manager';
import { WorkstationGate } from '@/modules/cameras/components/WorkstationGate';
import { CAMERA_SLOTS, type CameraSlotKey } from '@/modules/cameras/lib/slots';
import { uploadEvidence } from '@/modules/ocr/client';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { buildPass, type SlotShot } from '../lib/console';
import type { PassKind } from '../lib/constants';
import type { PassValues } from '../lib/schema';

interface Props { transactionId: string; kind: PassKind; canEnterManual: boolean }
const field = 'min-h-11 w-full rounded-md border bg-transparent px-3';
const button = 'min-h-11 rounded-md border px-4 font-semibold disabled:opacity-50';

export function PassCapture({ canConfigure, ...props }: Props & { canConfigure: boolean }) {
  return <WorkstationGate canConfigure={canConfigure}>{(stationId) => <Panel {...props} stationId={stationId} />}</WorkstationGate>;
}

function Panel({ transactionId, kind, canEnterManual, stationId }: Props & { stationId: string }) {
  const t = useTranslations('weighbridge');
  const cameras = useCameraManager(stationId);
  const [shots, setShots] = useState<Partial<Record<CameraSlotKey, SlotShot>>>({});
  const [previews, setPreviews] = useState<Partial<Record<CameraSlotKey, string>>>({});
  const [weightKg, setWeight] = useState('');
  const [manualReason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = useOfflineMutation<PassValues>({
    request: (body) => ({ route: `/api/weighbridge/transactions/${transactionId}/passes`, method: 'POST', body, orderKey: transactionId, label: t(`console.${kind}`) }),
  });
  const done = save.isSuccess;

  async function capture() {
    setBusy(true);
    setError('');
    try {
      for (const shot of await cameras.captureAll()) {
        if (!('blob' in shot)) continue;
        const evidenceId = await uploadEvidence({ blob: shot.blob, slot: shot.slot, stationId, capturedAt: shot.capturedAt }, t(`slot.${shot.slot}`));
        setShots((s) => ({ ...s, [shot.slot]: { evidenceId } }));
        setPreviews((p) => ({ ...p, [shot.slot]: URL.createObjectURL(shot.blob) }));
      }
    } catch {
      setError(t('console.failed'));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (busy || done || save.isPending) return;
    // No scale reading is sent, so buildPass records the weight as manual and requires a reason.
    const result = buildPass({ transactionId, kind, shots, weightKg, manualReason, canEnterManual, verified: true });
    if (!result.ok) {
      setError(`${result.slot ? `${t(`slot.${result.slot}`)}: ` : ''}${t(`errors.${result.code}`)}`);
      return;
    }
    setError('');
    save.mutate({ ...result.body, capturedAt: new Date().toISOString() });
  }

  const serverError = save.error ? (t.has(`errors.${save.error.code}`) ? t(`errors.${save.error.code}`) : t('console.failed')) : '';

  return (
    <section
      className="mx-auto flex max-w-5xl flex-col gap-4"
      onKeyDown={(e) => {
        if (e.key === 'F2') { e.preventDefault(); if (!busy && !done) void capture(); }
        if (e.key === 'Enter' && e.ctrlKey) submit();
      }}
    >
      <h1 className="text-xl font-bold">{t(`console.${kind}`)}</h1>
      <button type="button" autoFocus className={button} disabled={busy || done} onClick={() => void capture()}>{t('console.capture')}</button>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CAMERA_SLOTS.map((slot) => (
          <div key={slot} className="rounded-md border p-2">
            <p className="font-medium">{t(`slot.${slot}`)}</p>
            {previews[slot] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[slot]} alt={t(`slot.${slot}`)} className="aspect-video w-full object-cover" />
            ) : (
              <label className="block text-sm">
                {t('console.missing')}
                <input className={field} disabled={done} value={shots[slot]?.missingReason ?? ''} onChange={(e) => setShots((s) => ({ ...s, [slot]: { missingReason: e.target.value } }))} />
              </label>
            )}
          </div>
        ))}
      </div>
      <label>{t('console.weight')}<input className={`${field} text-2xl`} inputMode="decimal" disabled={done} value={weightKg} onChange={(e) => setWeight(e.target.value)} /></label>
      <label>{t('console.reason')}<input className={field} disabled={done} value={manualReason} onChange={(e) => setReason(e.target.value)} /></label>
      {(error || serverError) && <p role="alert" className="text-red-600 dark:text-red-400">{error || serverError}</p>}
      {done && <p role="status">{t(save.data.status === 'queued' ? 'console.queued' : 'console.saved')}</p>}
      <button type="button" className={button} disabled={busy || done || save.isPending} onClick={submit}>{t('console.save')}</button>
      <p className="text-sm opacity-70">{t('console.keys')}</p>
    </section>
  );
}

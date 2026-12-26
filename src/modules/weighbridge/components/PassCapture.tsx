'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@/i18n/navigation';
import { VisitHeader } from './VisitHeader';
import type { TransactionDetail } from '../server/detail';
import { saveReading } from '@/adapters/ocr/persist';
import { apiFetch } from '@/lib/api/client';
import { useCameraManager } from '@/modules/cameras/client/use-camera-manager';
import { Video } from '@/modules/cameras/components/Video';
import { WorkstationGate } from '@/modules/cameras/components/WorkstationGate';
import { CAMERA_SLOTS, DEFAULT_PURPOSE, type CameraSlotKey } from '@/modules/cameras/lib/slots';
import { loadOcrConfig, OcrVerifyCard, readCapture, uploadEvidence } from '@/modules/ocr/client';
import { checkPlatesAgree, checkWeightPlausible, needsVerification } from '@/modules/ocr/lib/checks';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { buildPass, type SlotShot } from '../lib/console';
import type { PassKind } from '../lib/constants';
import type { PassValues } from '../lib/schema';

interface Props { transactionId: string; kind: PassKind; canEnterManual: boolean }
type Kind = 'plate' | 'weight' | 'text';
type Read = Awaited<ReturnType<typeof readCapture>>;
interface Reading { slot: CameraSlotKey; kind: Kind; read: Read; blob: Blob; evidenceId: string; readingId: string; confirmed?: string }
type Assigned = { slot: CameraSlotKey; purpose: string; roi: { x: number; y: number; w: number; h: number } | null };
type Rules = Awaited<ReturnType<typeof loadOcrConfig>>;
const REASONS = ['not_connected', 'permission_denied', 'timeout', 'capture_failed', 'too_large'] as const;
const field = 'min-h-11 w-full rounded-md border bg-transparent px-3';
const button = 'min-h-11 rounded-md border px-4 font-semibold disabled:opacity-50';
const valueOf = (r: Reading) => r.confirmed ?? r.read.normalizedValue ?? r.read.rawText;

export function PassCapture({ canConfigure, ...props }: Props & { canConfigure: boolean }) {
  return <WorkstationGate canConfigure={canConfigure}>{(stationId) => <Panel {...props} stationId={stationId} />}</WorkstationGate>;
}

function Panel({ transactionId, kind, canEnterManual, stationId }: Props & { stationId: string }) {
  const t = useTranslations('weighbridge');
  const tc = useTranslations('cameras');
  const cameras = useCameraManager(stationId);
  const [shots, setShots] = useState<Partial<Record<CameraSlotKey, SlotShot>>>({});
  const [previews, setPreviews] = useState<Partial<Record<CameraSlotKey, string>>>({});
  const [readings, setReadings] = useState<Reading[]>([]);
  const [rules, setRules] = useState<Rules | null>(null);
  const [typedWeight, setWeight] = useState('');
  const [typedPlate, setPlate] = useState('');
  const [manualReason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ id: string; at: number | null } | null>(null);
  const visit = useQuery({ queryKey: ['weighbridge', transactionId], queryFn: () => apiFetch<TransactionDetail>(`/api/weighbridge/transactions/${transactionId}`) });
  const arrivalPlate = kind === 'departure' ? visit.data?.vehicle?.plateDisplay : undefined;
  const save = useOfflineMutation<PassValues>({
    onSaved: (r) => setSaved({ id: r.id, at: r.status === 'sent' ? Date.now() : null }),
    request: (body) => ({ route: `/api/weighbridge/transactions/${transactionId}/passes`, method: 'POST', body, orderKey: transactionId, label: t(`console.${kind}`) }),
  });
  const done = save.isSuccess;
  useEffect(() => { void loadOcrConfig().then(setRules).catch(() => undefined); }, []);

  async function capture() {
    setBusy(true);
    setError('');
    setReadings([]);
    setPreviews({});
    try {
      const assigned = await apiFetch<Assigned[]>(`/api/stations/${stationId}/cameras`).catch(() => [] as Assigned[]);
      for (const shot of await cameras.captureAll()) {
        if (!('blob' in shot)) {
          setShots((s) => ({ ...s, [shot.slot]: { missingReason: tc(`capture.missing.${shot.missing}`) } }));
          continue;
        }
        const { slot, blob } = shot;
        const evidenceId = await uploadEvidence({ blob, slot, stationId, capturedAt: shot.capturedAt }, t(`slot.${slot}`));
        setShots((s) => ({ ...s, [slot]: { evidenceId } }));
        setPreviews((p) => ({ ...p, [slot]: URL.createObjectURL(blob) }));
        const row = assigned.find((a) => a.slot === slot);
        const purpose = row?.purpose ?? DEFAULT_PURPOSE[slot];
        if (purpose === 'none') continue;
        const readKind: Kind = purpose === 'plate' ? 'plate' : purpose === 'scale_display' ? 'weight' : 'text';
        // A failed read still gets a card (plates) or the manual fallback (weight).
        const read = await readCapture(blob, readKind, undefined, readKind === 'weight' ? row?.roi : null)
          .catch(() => ({ kind: readKind, rawText: '', normalizedValue: null, confidence: 0, engine: 'none', engineVersion: '0', candidates: [] }) as unknown as Read);
        const found = read.normalizedValue ?? read.rawText;
        if (readKind === 'text' && !found) continue;
        if (readKind === 'weight' && !/^\d+(\.\d+)?$/.test(found)) continue;
        const readingId = await saveReading(evidenceId, read).catch(() => '');
        setReadings((all) => [...all, { slot, kind: readKind, read, blob, evidenceId, readingId }]);
      }
    } catch {
      setError(t('console.failed'));
    } finally {
      setBusy(false);
    }
  }

  const plates = readings.filter((r) => r.kind === 'plate');
  const scale = readings.find((r) => r.kind === 'weight' && r.readingId);
  const disagree = plates.length === 2 && !checkPlatesAgree(valueOf(plates[0]!), valueOf(plates[1]!), rules?.platesAgreeThreshold ?? 0.2).ok;
  const mismatch = (r: Reading) => r.kind === 'plate' && !!arrivalPlate && !checkPlatesAgree(valueOf(r), arrivalPlate, rules?.platesAgreeThreshold ?? 0.2).ok;
  const mustConfirm = (r: Reading) => r.kind !== 'text' && r.confirmed === undefined && (
    needsVerification({ kind: r.kind, confidence: r.read.confidence, value: valueOf(r) || null }, rules?.thresholds ?? { plate: 1, weight: 1 })
    || (r.kind === 'plate' && disagree)
    || mismatch(r)
    || (r.kind === 'weight' && !!rules?.weightRange && !checkWeightPlausible(valueOf(r), rules.weightRange).ok));
  // Offline there is no saved reading to confirm, so the weight falls back to manual entry.
  const pending = readings.filter((r) => mustConfirm(r) && (r.kind === 'plate' || r.readingId));

  function submit() {
    if (busy || done || save.isPending) return;
    if (pending.length) return setError(t('console.verifyFirst'));
    const merged = { ...shots };
    for (const r of readings) {
      const value = valueOf(r);
      const shot: SlotShot = { ...merged[r.slot] };
      if (r.kind === 'plate' && value) shot.plate = { readingId: r.readingId, value };
      if (r.kind === 'weight') shot.weightReadingId = r.readingId || undefined;
      if (r.kind === 'text') shot.textReadingId = r.readingId || undefined;
      merged[r.slot] = shot;
    }
    if (!plates.length && typedPlate.trim()) merged.front = { ...merged.front, plate: { readingId: '', value: typedPlate.trim() } };
    const result = buildPass({
      transactionId, kind, shots: merged, manualReason, canEnterManual, verified: true,
      scale: scale && { readingId: scale.readingId, value: scale.read.normalizedValue ?? scale.read.rawText },
      weightKg: scale ? valueOf(scale) : typedWeight,
    });
    if (!result.ok) return setError(`${result.slot ? `${t(`slot.${result.slot}`)}: ` : ''}${t(`errors.${result.code}`)}`);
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
      <VisitHeader id={transactionId} step={readings.length && !done ? (kind === 'arrival' ? 'verify_arrival' : 'verify_departure') : done ? (kind === 'arrival' ? 'loading' : 'review') : kind} saved={saved} />
      <h1 className="text-xl font-bold">{t(`console.${kind}`)}</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CAMERA_SLOTS.map((slot) => (
          <div key={slot} className="space-y-2 rounded-md border p-2">
            <p className="flex justify-between gap-2 font-medium">{t(`slot.${slot}`)}<span role="status" className="text-sm font-normal">{tc(`states.${cameras.slots[slot].state}`)}</span></p>
            <Video stream={cameras.slots[slot].stream} url={cameras.slots[slot].url} label={t(`slot.${slot}`)} />
            {previews[slot] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[slot]} alt={t(`slot.${slot}`)} className="w-full rounded-md" />
            ) : (
              <label className="block text-sm">
                {t('console.missing')}
                <select className={field} disabled={done} value={shots[slot]?.missingReason ?? ''} onChange={(e) => setShots((s) => ({ ...s, [slot]: { missingReason: e.target.value } }))}>
                  <option value="" className="text-black">{t('console.pickReason')}</option>
                  {REASONS.map((r) => <option key={r} value={tc(`capture.missing.${r}`)} className="text-black">{tc(`capture.missing.${r}`)}</option>)}
                </select>
              </label>
            )}
          </div>
        ))}
      </div>
      <button type="button" autoFocus className={button} disabled={busy || done} onClick={() => void capture()}>{busy ? t('console.reading') : t('console.capture')}</button>
      <div className="grid gap-3 md:grid-cols-2">
        {readings.filter((r) => r.kind !== 'weight' || r.readingId).map((r) => (
          <div key={r.evidenceId} className="space-y-1">
            <p className="font-medium">{t(`slot.${r.slot}`)}</p>
            {mustConfirm(r) && <p role="alert" className="text-amber-700 dark:text-amber-400">{t('console.verifyFirst')}</p>}
            {mismatch(r) && <p role="alert" className="font-semibold text-red-600 dark:text-red-400">{t('console.plateMismatch', { plate: arrivalPlate! })}</p>}
            <OcrVerifyCard image={r.blob} evidenceId={r.evidenceId} read={r.read} savedId={r.readingId}
              onDone={(value, readingId) => setReadings((all) => all.map((x) => (x.evidenceId === r.evidenceId ? { ...x, confirmed: value, readingId } : x)))} />
          </div>
        ))}
      </div>
      {!plates.length && kind === 'arrival' && (
        <label>{t('console.plate')}<input className={field} disabled={done} value={typedPlate} onChange={(e) => setPlate(e.target.value)} /></label>
      )}
      {scale ? (
        <p className="text-2xl font-semibold">{t('console.weight')}: {valueOf(scale)}</p>
      ) : canEnterManual ? (
        <>
          <label>{t('console.weight')}<input className={`${field} text-2xl`} inputMode="decimal" disabled={done} value={typedWeight} onChange={(e) => setWeight(e.target.value)} /></label>
          <label>{t('console.reason')}<input className={field} disabled={done} value={manualReason} onChange={(e) => setReason(e.target.value)} /></label>
        </>
      ) : <p role="alert">{t('errors.console_manual_forbidden')}</p>}
      {(error || serverError) && <p role="alert" className="text-red-600 dark:text-red-400">{error || serverError}</p>}
      {done && <p role="status">{t(save.data.status === 'queued' ? 'console.queued' : 'console.saved')}</p>}
      {done && (
        <div className="flex flex-wrap gap-2">
          {kind === 'arrival' ? (
            <>
              <Link className={`${button} flex items-center`} href={`/weighbridge/gate/${transactionId}?pass=departure`}>{t('actions.captureDeparture')}</Link>
              <Link className={`${button} flex items-center`} href="/weighbridge/gate">{t('actions.newVisit')}</Link>
            </>
          ) : <Link className={`${button} flex items-center`} href={`/weighbridge/transactions/${transactionId}/review`}>{t('steps.review')}</Link>}
        </div>
      )}
      <button type="button" className={button} disabled={busy || done || save.isPending || pending.length > 0} onClick={submit}>{t('console.save')}</button>
      <p className="text-sm opacity-70">{t('console.keys')}</p>
    </section>
  );
}

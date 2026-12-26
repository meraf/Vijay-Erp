'use client';
import { useCallback, useEffect, useState, type PointerEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import type { CameraSlotKey } from '../lib/slots';

type Roi = { x: number; y: number; w: number; h: number };
type Purpose = 'plate' | 'scale_display' | 'overall' | 'none';
type Row = { slot: string; sourceType: string; fingerprint: string; displayName: string; url: string | null; purpose: Purpose; roi: Roi | null };
const PURPOSES: Purpose[] = ['plate', 'scale_display', 'overall', 'none'];

/** Purpose and scale-display region of one assigned camera. The region is stored as fractions of the frame. */
export function SlotSettings({ stationId, slot, stream, shot, onSaved }: { stationId: string; slot: CameraSlotKey; stream?: MediaStream; shot?: string; onSaved: () => void }) {
  const t = useTranslations('cameras');
  const errorText = useApiErrorText();
  const [row, setRow] = useState<Row | null>(null);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const video = useCallback((el: HTMLVideoElement | null) => { if (el && el.srcObject !== (stream ?? null)) el.srcObject = stream ?? null; }, [stream]);

  useEffect(() => {
    let live = true;
    apiFetch<Row[]>(`/api/stations/${stationId}/cameras`)
      .then((list) => { if (live) setRow(list.find((r) => r.slot === slot) ?? null); })
      .catch((e: unknown) => { if (live) setFailure(e); });
    return () => { live = false; };
  }, [stationId, slot, stream]);

  if (!row) return failure != null ? <p role="alert" className="text-sm text-red-600">{errorText(failure).message}</p> : null;

  const change = (patch: Partial<Row>) => { setRow({ ...row, ...patch }); setSaved(false); };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!start) return;
    const p = point(e);
    const w = Math.abs(p.x - start.x);
    const h = Math.abs(p.y - start.y);
    if (w > 0.02 && h > 0.02) change({ roi: { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w, h } });
  };
  async function save() {
    if (!row) return;
    setBusy(true);
    try {
      const { sourceType, fingerprint, displayName, url, purpose, roi } = row;
      await apiFetch(`/api/stations/${stationId}/cameras/${slot}`, { method: 'PUT', mutationId: true, body: { sourceType, fingerprint, displayName, url: url ?? undefined, purpose, roi } });
      setFailure(null);
      setSaved(true);
      onSaved();
    } catch (e) { setFailure(e); } finally { setBusy(false); }
  }
  const pct = (n: number) => `${n * 100}%`;

  return (
    <div className="space-y-2">
      <label className="block text-sm">
        {t('setup.purpose')}
        <select className="mt-1 block min-h-11 w-full rounded-md border border-border bg-transparent px-2" value={row.purpose} onChange={(e) => change({ purpose: e.target.value as Purpose })}>
          {PURPOSES.map((p) => <option key={p} value={p} className="text-black">{t(`purposes.${p}`)}</option>)}
        </select>
      </label>
      {row.purpose === 'scale_display' && (
        <>
          <p className="text-sm">{t('setup.drawRoi')}</p>
          <div className="relative touch-none select-none overflow-hidden rounded-md" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setStart(point(e)); }} onPointerMove={drag} onPointerUp={() => setStart(null)} onPointerCancel={() => setStart(null)}>
            {/* A test photo has the exact frame that OCR reads, so it is preferred over the live preview. */}
            {shot
              // eslint-disable-next-line @next/next/no-img-element -- local blob: URL
              ? <img src={shot} alt={t('setup.shot')} draggable={false} className="block w-full" />
              : row.sourceType !== 'usb' && row.url
              // eslint-disable-next-line @next/next/no-img-element -- network camera
              ? <img src={row.url} alt={t(`slots.${slot}`)} draggable={false} className="block w-full" />
              : <video ref={video} autoPlay muted playsInline aria-label={t(`slots.${slot}`)} className="block min-h-40 w-full bg-black" />}
            {row.roi && <div aria-hidden className="pointer-events-none absolute border-2 border-yellow-400" style={{ left: pct(row.roi.x), top: pct(row.roi.y), width: pct(row.roi.w), height: pct(row.roi.h) }} />}
          </div>
          {row.roi && <Button variant="secondary" onClick={() => change({ roi: null })}>{t('setup.clearRoi')}</Button>}
        </>
      )}
      <Button onClick={save} disabled={busy}>{t('setup.save')}</Button>
      {saved && <p role="status" className="text-sm">{t('setup.saved')}</p>}
      {failure != null && <p role="alert" className="text-sm text-red-600">{errorText(failure).message}</p>}
    </div>
  );
}

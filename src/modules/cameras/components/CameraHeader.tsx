'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { apiFetch } from '@/lib/api/client';
import { useCan } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { getStationId } from '../client/station';
import { publish, useSelectedStation } from '../client/store';
import { useCameraManager } from '../client/use-camera-manager';
import { CAMERA_SLOTS, type CameraSlotKey } from '../lib/slots';
import { Video } from './Video';

export function CameraHeader() {
  const t = useTranslations('cameras');
  const locale = useLocale();
  const errorText = useApiErrorText();
  const canView = useCan('cameras.view');
  const canConfigure = useCan('cameras.configure');
  const selected = useSelectedStation();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => setStored(getStationId()), []);
  const stationId = canView ? selected ?? stored : null;
  const cameras = useCameraManager(stationId);
  const { slots, unknown, newCamera, ready, error, permissionDenied, captureAll, reconnect, reload, dismissNewCamera } = cameras;
  const [picked, setPicked] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaStream>();
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const camera = canConfigure ? unknown.find((c) => c.fingerprint === picked) ?? newCamera : null;
  const assign = useCallback((fingerprint: string) => setPicked(fingerprint), []);

  useEffect(() => {
    publish(stationId ? { ...cameras, stationId, assign } : null);
  }, [stationId, slots, unknown, ready, error, permissionDenied, captureAll, reconnect, reload, assign]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!camera?.deviceId) return;
    let stream: MediaStream | undefined;
    let closed = false;
    navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: camera.deviceId } } }).then(
      (s) => { if (closed) s.getTracks().forEach((x) => x.stop()); else setPreview((stream = s)); },
      () => undefined,
    );
    return () => { closed = true; stream?.getTracks().forEach((x) => x.stop()); setPreview(undefined); };
  }, [camera?.deviceId]);

  const close = () => { setPicked(null); setFailure(null); dismissNewCamera(); };
  async function save(slot: CameraSlotKey) {
    if (!camera || !stationId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/stations/${stationId}/cameras/${slot}`, { method: 'PUT', mutationId: true,
        body: { sourceType: 'usb', fingerprint: camera.fingerprint, displayName: (camera.label || t(`slots.${slot}`)).slice(0, 120) } });
      close();
      reload();
    } catch (e) { setFailure(e); } finally { setBusy(false); }
  }

  if (!canView) return null;
  const assigned = CAMERA_SLOTS.filter((s) => slots[s].state !== 'unassigned');
  const online = assigned.filter((s) => slots[s].state === 'connected').length;
  return (
    <>
      <Link href={`/${locale}/cameras`} aria-label={t('health', { online, total: assigned.length })} className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md text-sm">
        <Camera className={online < assigned.length ? 'size-5 text-red-600' : 'size-5'} />
        {assigned.length > 0 && <span>{online}/{assigned.length}</span>}
      </Link>
      <Dialog open={!!camera} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent hideClose aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{t('dialog.title')}</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            <Video stream={preview} label={camera?.label || t('dialog.title')} />
            <div className="grid grid-cols-2 gap-2">
              {CAMERA_SLOTS.map((s) => (
                <Button key={s} className="h-auto min-h-16 flex-col whitespace-normal" disabled={busy} onClick={() => save(s)}>
                  <span>{t(`slots.${s}`)}</span>
                  {slots[s].state !== 'unassigned' && <span className="text-xs">{t('dialog.replace')}</span>}
                </Button>
              ))}
            </div>
            {failure != null && <p role="alert" className="text-sm text-red-600">{errorText(failure).message}</p>}
          </DialogBody>
          <DialogFooter><Button variant="secondary" onClick={close}>{t('dialog.notNow')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

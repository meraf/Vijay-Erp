import { encodeJpegUnder } from '@/modules/offline/client/encode-jpeg';
import type { CameraSlotKey } from '../lib/slots';

export type MissingReason = 'not_connected' | 'permission_denied' | 'timeout' | 'capture_failed' | 'too_large';
export interface Still { blob: Blob; width: number; height: number }
export interface Shutter { shoot(): Promise<Still>; done(): void }
export type CaptureResult =
  | (Still & { slot: CameraSlotKey; capturedAt: string; deviceFingerprint: string })
  | { slot: CameraSlotKey; missing: MissingReason };
export interface CaptureSource { slot: CameraSlotKey; fingerprint: string; prepare?: () => Promise<Shutter>; missing?: MissingReason; onFail?: () => void }
export interface CaptureDeps { encode(blob: Blob): Promise<Blob>; measure(blob: Blob): Promise<{ width: number; height: number }>; now(): Date; timeoutMs: number }

/** Live preview is kept small so four cameras fit on one USB bus and a weak PC. */
export const PREVIEW: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 10 } };

let quality = 0.92;
export function applyCameraConfig(c: { previewWidth: number; previewFps: number; captureQuality: number }) {
  Object.assign(PREVIEW, { width: { ideal: c.previewWidth }, height: { ideal: Math.round((c.previewWidth * 9) / 16) }, frameRate: { ideal: c.previewFps } });
  quality = c.captureQuality / 100;
}

async function measure(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}
export const browserDeps: CaptureDeps = { encode: (blob) => encodeJpegUnder(blob), measure, now: () => new Date(), timeoutMs: 6000 };

/** Raises the track to full resolution before the shutter instant; `done` returns it to preview size. */
export async function prepareStream(stream: MediaStream): Promise<Shutter> {
  const track = stream.getVideoTracks()[0]!;
  const video = document.createElement('video');
  const done = () => { video.srcObject = null; void track.applyConstraints(PREVIEW).catch(() => undefined); };
  const caps = track.getCapabilities?.();
  if (caps?.width?.max && caps.height?.max) {
    await track.applyConstraints({ width: { ideal: caps.width.max }, height: { ideal: caps.height.max } }).catch(() => undefined);
  }
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
    if (!video.videoWidth) await new Promise((resolve) => { video.onloadeddata = resolve; });
  } catch (error) { done(); throw error; }
  const fromCanvas = () => new Promise<Still>((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return reject(new Error('no_canvas'));
    context.drawImage(video, 0, 0);
    canvas.toBlob((blob) => (blob ? resolve({ blob, width: canvas.width, height: canvas.height }) : reject(new Error('no_frame'))), 'image/jpeg', quality);
  });
  const Photo = (globalThis as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(): Promise<Blob> } }).ImageCapture;
  return {
    done,
    async shoot() {
      if (Photo) {
        try { const blob = await new Photo(track).takePhoto(); return { blob, ...(await measure(blob)) }; }
        catch { /* many webcams reject takePhoto: use the video frame */ }
      }
      return fromCanvas();
    },
  };
}

/** Gateway and URL cameras serve a snapshot; the gateway must allow this origin (CORS). */
export async function prepareUrl(url: string): Promise<Shutter> {
  return {
    done: () => undefined,
    async shoot() {
      const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('unreachable');
      const blob = await response.blob();
      return { blob, ...(await measure(blob)) };
    },
  };
}

class Timeout extends Error {}
function within<T>(work: Promise<T>, ms: number, late?: (value: T) => void) {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => { over = true; reject(new Timeout()); }, ms);
    work.then(
      (value) => { clearTimeout(timer); if (over) late?.(value); else resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}
const reasonOf = (e: unknown): MissingReason =>
  e instanceof Timeout ? 'timeout' : (e as { code?: string }).code === 'blob_too_large' ? 'too_large' : 'capture_failed';

/** Prepares every camera first, then fires all shutters together. One failure never blocks the others. */
export async function captureStills(sources: CaptureSource[], deps: CaptureDeps = browserDeps): Promise<CaptureResult[]> {
  const ready = await Promise.all(sources.map(async (source) => {
    if (!source.prepare) return { source, missing: source.missing ?? ('not_connected' as const) };
    try { return { source, shutter: await within(source.prepare(), deps.timeoutMs, (s) => s.done()) }; }
    catch (e) { source.onFail?.(); return { source, missing: reasonOf(e) }; }
  }));
  const capturedAt = deps.now().toISOString();
  return Promise.all(ready.map(async ({ source, shutter, missing }): Promise<CaptureResult> => {
    const { slot } = source;
    if (!shutter) return { slot, missing: missing! };
    try {
      const raw = await within(shutter.shoot(), deps.timeoutMs).catch((e) => { source.onFail?.(); throw e; });
      const blob = await within(deps.encode(raw.blob), deps.timeoutMs * 2);
      const { width, height } = blob === raw.blob ? raw : await deps.measure(blob);
      return { slot, blob, width, height, capturedAt, deviceFingerprint: source.fingerprint };
    } catch (e) {
      return { slot, missing: reasonOf(e) };
    } finally {
      shutter.done();
    }
  }));
}

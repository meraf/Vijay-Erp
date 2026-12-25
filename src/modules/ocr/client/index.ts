'use client';
import { readImage, type OcrConfig, type OcrKind } from '@/adapters/ocr';
import { apiFetch } from '@/lib/api/client';
import { newId } from '@/lib/ids';
import { queueBlobUpload } from '@/modules/offline/client';

export interface EvidenceCapture { blob: Blob; stationId?: string; slot?: 'front' | 'rear' | 'middle' | 'fourth'; capturedAt?: string }

/** Queues a JPEG capture (the outbox adds `file` and `sha256`) and returns the evidence id. */
export async function uploadEvidence(c: EvidenceCapture, label: string) {
  const id = newId();
  const fields: Record<string, string> = { id, capturedAt: c.capturedAt ?? new Date().toISOString() };
  if (c.stationId) fields.stationId = c.stationId;
  if (c.slot) fields.slot = c.slot;
  await queueBlobUpload(c.blob, { route: '/api/evidence', fileName: `${id}.jpg`, label, fields, holdForRecord: false });
  return id;
}

export interface OcrClientConfig extends OcrConfig { workerConfigured: boolean; thresholds?: { plate: number; weight: number }; weightRange?: { min: string; max: string }; platesAgreeThreshold?: number; requireOverrideReason?: boolean }

const BROWSER: OcrConfig = { driver: 'browser', workerAccess: 'server' };
let cached: Promise<OcrClientConfig> | null = null;

/** The server's driver choice (`OCR_DRIVER`), kept for the page's lifetime. */
export function loadOcrConfig() {
  cached ??= apiFetch<OcrClientConfig>('/api/ocr/config').catch((error) => { cached = null; throw error; });
  return cached;
}

/** Reads with the configured driver; offline, when the choice cannot be loaded, the browser reads. */
export async function readCapture(image: Blob, kind: OcrKind, config?: OcrConfig, roi?: { x: number; y: number; w: number; h: number } | null) {
  return readImage({ image, kind, roi }, config ?? (await loadOcrConfig().catch(() => BROWSER)));
}

export { OcrVerifyCard } from './OcrVerifyCard';

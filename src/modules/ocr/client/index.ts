'use client';
import { readImage, type OcrConfig, type OcrKind } from '@/adapters/ocr';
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

export const readCapture = (image: Blob, kind: OcrKind, config: OcrConfig = { driver: 'browser', workerAccess: 'server' }) =>
  readImage({ image, kind }, config);

export { OcrVerifyCard } from './OcrVerifyCard';

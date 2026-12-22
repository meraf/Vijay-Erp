import { newId } from '@/lib/ids';
import type { readImage } from './index';

/** Saves one read through the audited API; the evidence photo must already be uploaded. */
export async function saveReading(evidenceId: string, read: Awaited<ReturnType<typeof readImage>>) {
  const id = newId();
  const { kind, rawText, normalizedValue, confidence, engine, engineVersion, candidates } = read;
  const res = await fetch('/api/ocr/readings', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-client-mutation-id': id },
    body: JSON.stringify({ evidenceId, readings: [{ id, kind, rawText: rawText.slice(0, 500), normalizedValue, confidence, engine, engineVersion, candidates }] }),
  });
  if (!res.ok) throw new Error('save_failed');
  return id;
}

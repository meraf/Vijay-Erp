import { rankPlateCandidates } from '@/modules/ocr/lib';
import { readInBrowser } from './browser';
import type { Roi } from './preprocess';
import { readOnWorker } from './worker';

export type OcrKind = 'plate' | 'weight' | 'text';
export interface OcrConfig { driver: 'browser' | 'worker'; workerAccess: 'server' | 'browser'; workerUrl?: string; workerToken?: string }
export interface ReadRequest { image: Blob; kind: OcrKind; roi?: Roi | null; hints?: { language?: string } }
export interface RawRead { engine: string; engineVersion: string; candidates: { text: string; confidence: number }[] }

export async function readImage(req: ReadRequest, config: OcrConfig) {
  const raw = config.driver === 'worker' ? await readOnWorker(req, config) : await readInBrowser(req);
  const best = raw.candidates[0];
  const normalized = req.kind === 'plate' ? rankPlateCandidates(raw.candidates)[0]?.value : best?.text.replace(/\s/g, '');
  return { ...raw, kind: req.kind, rawText: best?.text ?? '', normalizedValue: normalized || null, confidence: best?.confidence ?? 0 };
}

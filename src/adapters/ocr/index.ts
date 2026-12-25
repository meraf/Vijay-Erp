import { rankPlateCandidates } from '@/modules/ocr/lib';
import { readInBrowser } from './browser';
import type { Roi } from './preprocess';
import { readOnWorker, WorkerError } from './worker';

export type OcrKind = 'plate' | 'weight' | 'text';
export interface OcrConfig { driver: 'browser' | 'worker'; workerAccess: 'server' | 'browser'; workerUrl?: string; workerToken?: string; patterns?: Parameters<typeof rankPlateCandidates>[1] }
export interface ReadRequest { image: Blob; kind: OcrKind; roi?: Roi | null; hints?: { language?: string } }
export interface Box { x: number; y: number; w: number; h: number }
/** `characters` and `bbox` come from the worker only; `bbox` is in fractions of the image. */
export interface Candidate { text: string; confidence: number; characters?: { char: string; confidence: number }[]; bbox?: Box; sources?: string[] }
export interface RawRead { engine: string; engineVersion: string; candidates: Candidate[] }

/** The worker when it can be reached; otherwise this device reads. */
async function read(req: ReadRequest, config: OcrConfig): Promise<RawRead> {
  if (config.driver !== 'worker' || (typeof navigator !== 'undefined' && !navigator.onLine)) return readInBrowser(req);
  return readOnWorker(req, config).catch((error) => {
    if (error instanceof WorkerError && error.code === 'worker_unavailable') return readInBrowser(req);
    throw error;
  });
}

export async function readImage(req: ReadRequest, config: OcrConfig) {
  const raw = await read(req, config);
  const best = raw.candidates[0];
  // A voted result (it has `sources`) is already ranked: do not let plate presets reorder it.
  const normalized = req.kind === 'plate' ? (best?.sources ? best.text : rankPlateCandidates(raw.candidates, config.patterns)[0]?.value) : best?.text.replace(/\s/g, '');
  return { ...raw, kind: req.kind, rawText: best?.text ?? '', normalizedValue: normalized || null, confidence: best?.confidence ?? 0 };
}

/** Pure helpers for the OCR Lab. */
const KNOWN = new Set(['worker_unavailable', 'worker_unauthorized', 'worker_busy', 'worker_rejected', 'worker_not_configured', 'invalid_upload']);

/** Message key (inside `ocr`) for a failed read; anything else failed inside the browser reader. */
export const ocrErrorKey = (code: string | null) => `errors.${code && KNOWN.has(code) ? code : 'read_failed'}`;

/** Scales down (never up) so that the longer side is at most `max`. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Label sizes and the text carried by the QR code on batch and bundle labels. */
export const LABEL_MIN_MM = 40;
export const LABEL_MAX_MM = 210;
export interface LabelSize { widthMm: number; heightMm: number }
export const DEFAULT_LABEL_SIZE: LabelSize = { widthMm: 100, heightMm: 150 };

export function validateLabelSize(size: LabelSize): boolean {
  const ok = (v: number) => Number.isFinite(v) && v >= LABEL_MIN_MM && v <= LABEL_MAX_MM;
  return ok(size.widthMm) && ok(size.heightMm);
}

export const batchQrPayload = (batchNo: string) => `RBR:B:${batchNo}`;
export const bundleQrPayload = (bundleNo: string) => `RBR:D:${bundleNo}`;

export type ScannedCode = { kind: 'batch' | 'bundle' | 'any'; no: string };
/**
 * Reads what a scanner or the keyboard delivers: our QR payloads, or a bare number
 * (a bare number is looked up as a batch first, then as a bundle).
 */
export function parseLabelCode(input: string): ScannedCode | null {
  const text = input.trim();
  if (!text || text.length > 120 || /[\u0000-\u001f]/.test(text)) return null;
  const qr = /^RBR:([BD]):(.+)$/.exec(text);
  if (qr) return { kind: qr[1] === 'B' ? 'batch' : 'bundle', no: qr[2]!.trim() };
  return { kind: 'any', no: text };
}

/** What a label shows, already formatted for its language by the server. */
export interface LabelData {
  kind: 'batch' | 'bundle';
  company: string;
  product: string;
  productCode: string;
  /** e.g. "12 mm"; empty when the product has no size. */
  size: string;
  grade: string;
  batchNo: string;
  heatNo: string;
  bundleNo: string | null;
  weight: string;
  pieces: string;
  length: string;
  date: string;
  qrPayload: string;
}
export const labelCode = (label: Pick<LabelData, 'kind' | 'batchNo' | 'bundleNo'>) => (label.kind === 'bundle' ? label.bundleNo ?? label.batchNo : label.batchNo);

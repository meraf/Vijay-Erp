import type { LabelSize } from './label';

/** ZPL printers cannot draw Devanagari or Ethiopic, so everything sent to them is plain ASCII. */
export function toAscii(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[^\x20-\x7e]+/g, '?').trim();
}

/** With ^FH\ in front of ^FD, these characters would end or alter the field, so they are sent as \hh. */
export function escapeZplField(text: string): string {
  return toAscii(text).replace(/[\^~\\]/g, (c) => `\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

export const mmToDots = (mm: number, dpi: number) => Math.round((mm * dpi) / 25.4);

export interface ZplLabelInput {
  company: string;
  product: string;
  size: string;
  grade: string;
  batchNo: string;
  heatNo: string;
  bundleNo: string | null;
  weight: string;
  pieces: string;
  date: string;
  qrPayload: string;
  humanCode: string;
  /** Captions in English (ASCII), from the `labels.zpl.*` messages. */
  captions: { batch: string; heat: string; bundle: string; weight: string; pieces: string; date: string };
}

export function buildZpl(input: ZplLabelInput, size: LabelSize, dpi = 203): string {
  const width = mmToDots(size.widthMm, dpi);
  const height = mmToDots(size.heightMm, dpi);
  const margin = mmToDots(4, dpi);
  const box = width - margin * 2;
  const base = Math.max(18, Math.round(width / 24));
  let y = margin;
  const out: string[] = ['^XA', '^CI28', `^PW${width}`, `^LL${height}`, '^LH0,0'];
  const text = (value: string, fontSize: number, lines = 1) => {
    if (!value) return;
    out.push(`^FO${margin},${y}^A0N,${fontSize},${fontSize}^FB${box},${lines},0,L,0^FH\\^FD${escapeZplField(value)}^FS`);
    y += Math.round(fontSize * 1.3) * lines;
  };
  text(input.company, base);
  y += Math.round(base * 0.3);
  text(input.product, Math.round(base * 1.4), 2);
  text([input.size, input.grade].filter(Boolean).join('  '), base);
  y += Math.round(base * 0.4);
  text(`${input.captions.batch}: ${input.batchNo}`, Math.round(base * 1.2));
  text(`${input.captions.heat}: ${input.heatNo || '-'}`, base);
  if (input.bundleNo) text(`${input.captions.bundle}: ${input.bundleNo}`, Math.round(base * 1.2));
  text(`${input.captions.weight}: ${input.weight}`, base);
  if (input.pieces) text(`${input.captions.pieces}: ${input.pieces}`, base);
  text(`${input.captions.date}: ${input.date}`, base);
  const magnification = width >= 600 ? 6 : width >= 400 ? 4 : 3;
  const qrY = Math.max(y + Math.round(base * 0.5), height - margin - magnification * 40);
  out.push(`^FO${margin},${qrY}^BQN,2,${magnification}^FH\\^FDQA,${escapeZplField(input.qrPayload)}^FS`);
  out.push(`^FO${margin + magnification * 40},${qrY + Math.round(base * 0.4)}^A0N,${base},${base}^FB${Math.max(box - magnification * 40, 50)},2,0,L,0^FH\\^FD${escapeZplField(input.humanCode)}^FS`);
  out.push('^XZ');
  return `${out.join('\n')}\n`;
}

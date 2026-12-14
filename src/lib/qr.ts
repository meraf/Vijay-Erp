import QRCode from 'qrcode';

export function assertQrValue(value: string) {
  if (!value || value.length > 1000) throw new RangeError('invalid_qr_value');
}
const options = (size: number) => ({ width: size, margin: 4, errorCorrectionLevel: 'M' as const });

/** Server only (returns a Node Buffer). */
export async function qrPngBuffer(value: string, size = 256) {
  assertQrValue(value);
  return QRCode.toBuffer(value, options(size));
}
/** Works on the server and in the browser. */
export async function qrDataUrl(value: string, size = 256) {
  assertQrValue(value);
  return QRCode.toDataURL(value, options(size));
}

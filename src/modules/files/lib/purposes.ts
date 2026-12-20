/**
 * What may be uploaded for which purpose. The server is the authority: the browser only mirrors these limits.
 * Vercel functions accept about 4.5 MB per request, so no limit goes above 3.5 MB (browsers shrink photos to JPEG first).
 */
export interface PurposeRule {
  mimes: readonly string[];
  maxBytes: number;
  /** Needed to upload or delete. */
  write: string;
  /** Needed to download. */
  read: string;
}

const IMAGES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const FILE_PURPOSES = {
  'company-image': { mimes: ['image/png', 'image/jpeg'], maxBytes: 1_000_000, write: 'settings.manage', read: 'settings.view' },
  'weighbridge-photo': { mimes: IMAGES, maxBytes: 3_500_000, write: 'weighbridge.operate', read: 'weighbridge.view' },
  'attendance-photo': { mimes: IMAGES, maxBytes: 3_500_000, write: 'attendance.enter', read: 'attendance.view' },
  'inventory-attachment': { mimes: [...IMAGES, 'application/pdf'], maxBytes: 3_500_000, write: 'inventory.receive', read: 'inventory.view' },
  attachment: { mimes: [...IMAGES, 'application/pdf'], maxBytes: 3_500_000, write: 'masterdata.manage', read: 'masterdata.view' },
} as const satisfies Record<string, PurposeRule>;

export type FilePurpose = keyof typeof FILE_PURPOSES;
export const PURPOSE_KEYS = Object.keys(FILE_PURPOSES) as FilePurpose[];
export const isPurpose = (value: unknown): value is FilePurpose => typeof value === 'string' && Object.hasOwn(FILE_PURPOSES, value);

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
export const extensionFor = (mime: string): string | undefined => EXTENSIONS[mime];

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) => signature.every((b, i) => bytes[offset + i] === b);

/** True when the first bytes really are the declared type, so a renamed script cannot pass as a picture. */
export function matchesSignature(mime: string, bytes: Uint8Array): boolean {
  switch (mime) {
    case 'image/jpeg': return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/png': return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp': return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    case 'application/pdf': return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]);
    default: return false;
  }
}

export type UploadProblem = 'unknown_purpose' | 'empty_file' | 'file_too_large' | 'mime_not_allowed' | 'content_mismatch';

/** The first reason an upload must be refused, or null. */
export function checkUpload(purpose: string, mime: string, bytes: Uint8Array): { problem: UploadProblem; params: Record<string, unknown> } | null {
  if (!isPurpose(purpose)) return { problem: 'unknown_purpose', params: { purpose } };
  const rule: PurposeRule = FILE_PURPOSES[purpose];
  if (bytes.byteLength === 0) return { problem: 'empty_file', params: {} };
  if (bytes.byteLength > rule.maxBytes) return { problem: 'file_too_large', params: { maxBytes: rule.maxBytes } };
  if (!rule.mimes.includes(mime)) return { problem: 'mime_not_allowed', params: { mime, allowed: rule.mimes.join(', ') } };
  if (!matchesSignature(mime, bytes)) return { problem: 'content_mismatch', params: { mime } };
  return null;
}

export type ByteRange = { start: number; end: number };
/** `Range: bytes=...` for a file of `size` bytes: a closed range, null (serve everything) or 'unsatisfiable'. Single ranges only. */
export function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (size === 0) return 'unsatisfiable';
  let start: number;
  let end: number;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return 'unsatisfiable';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

/** True when an `If-None-Match` header names this strong ETag (or `*`). */
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((part) => {
    const v = part.trim().replace(/^W\//, '');
    return v === '*' || v === etag;
  });
}

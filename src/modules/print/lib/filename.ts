/** Keeps letters of every script; removes path, control and text-direction characters. */
export function safeFileName(name: string, max = 120) {
  const cleaned = name
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f<>:"/\\|?*\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
  const extension = /\.[A-Za-z0-9]{1,8}$/.exec(cleaned)?.[0] ?? '';
  const stem = Array.from(cleaned.slice(0, cleaned.length - extension.length)).slice(0, max - extension.length).join('').trim();
  return (stem || 'document') + extension;
}

/** Content-Disposition with an ASCII fallback and the real name as RFC 5987 UTF-8. */
export function contentDisposition(fileName: string, disposition: 'inline' | 'attachment' = 'inline') {
  const safe = safeFileName(fileName);
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_');
  const encoded = encodeURIComponent(safe).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Removes values that could identify a person or unlock something. */
export const scrub = (text: string) => text
  .replace(/params:[\s\S]*/i, 'params: [redacted]')
  .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[url]')
  .replace(/[^\s@]+@[^\s@]+\.\w+/g, '[email]')
  .replace(/\b(bearer|token|password|secret)\b\s*[=:]?\s*\S+/gi, '$1 [redacted]')
  .replace(/\)=\([^)]*\)/g, ')=([redacted])')
  .replace(/'[^']*'|"[^"]*"/g, '[value]')
  .replace(/\d{6,}/g, '[number]')
  .slice(0, 500);

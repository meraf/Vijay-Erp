export type RejectCode = 'tooLarge' | 'wrongType' | 'tooMany';
export interface Rejection {
  file: File;
  code: RejectCode;
}

/** True when the file matches one entry of an `accept` list: '.pdf', 'image/png', or 'image/*'. */
export function matchesAccept(file: { name: string; type: string }, accept: readonly string[] | undefined): boolean {
  if (!accept || accept.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

export interface ValidateOptions {
  accept?: readonly string[];
  maxSizeBytes?: number;
  maxFiles?: number;
  /** Files already held, counted against maxFiles. */
  existing?: number;
}

export function validateFiles(files: readonly File[], o: ValidateOptions): { accepted: File[]; rejected: Rejection[] } {
  const accepted: File[] = [];
  const rejected: Rejection[] = [];
  const room = o.maxFiles === undefined ? Infinity : Math.max(0, o.maxFiles - (o.existing ?? 0));
  for (const file of files) {
    if (!matchesAccept(file, o.accept)) rejected.push({ file, code: 'wrongType' });
    else if (o.maxSizeBytes !== undefined && file.size > o.maxSizeBytes) rejected.push({ file, code: 'tooLarge' });
    else if (accepted.length >= room) rejected.push({ file, code: 'tooMany' });
    else accepted.push(file);
  }
  return { accepted, rejected };
}

/** 3_500_000 -> '3.3 MB'. Numbers only; the unit letters are international. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}

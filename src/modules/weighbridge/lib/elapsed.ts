/** Elapsed time as h:mm (Latin digits, no unit words to translate). */
export function elapsed(from: string | Date, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(from).getTime()) / 60000));
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

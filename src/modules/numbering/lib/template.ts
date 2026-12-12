export type ResetPolicy = 'never' | 'yearly' | 'monthly' | 'daily';

function dateParts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { YYYY: p.year!, YY: p.year!.slice(2), MM: p.month!, DD: p.day! };
}

export function scopeKey(reset: ResetPolicy, at: Date, timeZone: string) {
  const { YYYY, MM, DD } = dateParts(at, timeZone);
  return { never: 'all', yearly: YYYY, monthly: `${YYYY}-${MM}`, daily: `${YYYY}-${MM}-${DD}` }[reset];
}

/** Rejects templates that would repeat numbers after a reset. */
export function isValidTemplate(template: string, reset: ResetPolicy) {
  const tokens: string[] = template.match(/\{[^}]*\}/g) ?? [];
  if (tokens.some((t) => !/^\{(YYYY|YY|MM|DD|PREFIX|SEQ:[1-9])\}$/.test(t))) return false;
  const has = (t: string) => tokens.includes(`{${t}}`);
  const year = has('YYYY') || has('YY');
  const dated = { never: true, yearly: year, monthly: year && has('MM'), daily: year && has('MM') && has('DD') }[reset];
  return dated && tokens.filter((t) => t.startsWith('{SEQ:')).length === 1;
}

export function renderNumber(template: string, ctx: { seq: number | bigint; prefix?: string; at: Date; timeZone: string }) {
  const values: Record<string, string> = { ...dateParts(ctx.at, ctx.timeZone), PREFIX: ctx.prefix ?? '' };
  return template.replace(/\{(YYYY|YY|MM|DD|PREFIX|SEQ:([1-9]))\}/g, (_, token: string, width?: string) =>
    width ? String(ctx.seq).padStart(Number(width), '0') : values[token]!);
}

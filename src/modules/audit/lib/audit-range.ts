import { localInputToIso } from '@/components/ui/datetime-logic';

const addDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Calendar days chosen on the screen (in the plant time zone) -> the instants the API filters on. `to` is the end of that day. */
export function dayRangeToIso(from: string | null, to: string | null, timeZone: string): { from?: string; to?: string } {
  const out: { from?: string; to?: string } = {};
  const start = from ? localInputToIso(`${from}T00:00`, timeZone) : null;
  const end = to ? localInputToIso(`${addDay(to)}T00:00`, timeZone) : null;
  if (start) out.from = start;
  if (end) out.to = end;
  return out;
}

// ZKTeco-style ADMS text protocol. Pure functions: no I/O.

/** A punch exactly as the terminal reported it. `at` is the terminal's wall clock: the ERP applies the plant time zone. */
export interface Punch { pin: string; at: string; status: number | null; verify: number | null; workCode: string }
export interface Parsed { punches: Punch[]; rejected: string[]; total: number }

const PIN = /^[A-Za-z0-9]{1,20}$/; // same rule as employees.device_pin
const SERIAL = /^[A-Za-z0-9_-]{1,40}$/;
const STAMP = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

export const isSerial = (value: string | null | undefined): value is string => typeof value === 'string' && SERIAL.test(value);

function validStamp(value: string): boolean {
  const m = STAMP.exec(value);
  if (!m) return false;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  return y >= 2000 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
}

const code = (value: string | undefined) => (value && /^\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : null);

/** Tab-separated `PIN, timestamp, status, verify, workcode` lines; extra columns are ignored. */
export function parseAttlog(body: string): Parsed {
  const punches: Punch[] = [];
  const rejected: string[] = [];
  let total = 0;
  for (const line of body.split(/\r\n|\n|\r/)) {
    if (!line.trim()) continue;
    total++;
    const [pin = '', at = '', status, verify, workCode = ''] = line.split('\t');
    if (PIN.test(pin.trim()) && validStamp(at.trim())) {
      punches.push({ pin: pin.trim(), at: at.trim(), status: code(status), verify: code(verify), workCode: workCode.trim().slice(0, 20) });
    } else rejected.push(line.slice(0, 200));
  }
  return { punches, rejected, total };
}

/** Acknowledges every line received, so one bad line never makes the terminal resend the whole batch for ever. */
export const ack = (count: number) => `OK:${count}`;

/** Answer to the registration handshake. `stamp` tells the terminal what it has already uploaded. */
export function handshake(serial: string, stamp: string, timeZoneMinutes: number | null): string {
  const lines = [
    `GET OPTION FROM: ${serial}`, `ATTLOGStamp=${stamp}`, 'OPERLOGStamp=9999', 'ATTPHOTOStamp=None',
    'ErrorDelay=30', 'Delay=10', 'TransTimes=00:00;12:00', 'TransInterval=1', 'TransFlag=TransData AttLog', 'Realtime=1', 'Encrypt=None',
  ];
  // Terminals read whole hours as hours and anything else as minutes (India: 330).
  if (timeZoneMinutes !== null) lines.push(`TimeZone=${timeZoneMinutes % 60 === 0 ? timeZoneMinutes / 60 : timeZoneMinutes}`);
  return `${lines.join('\n')}\n`;
}

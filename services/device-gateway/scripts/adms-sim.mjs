#!/usr/bin/env node
// ADMS terminal simulator: handshake, upload punches, poll. Like a real terminal it resends until it gets OK.
// node scripts/adms-sim.mjs --sn SIM0001 --pins 1001,1002 [--url http://127.0.0.1:8081] [--every 30]
import { parseArgs } from 'node:util';

const { values: v } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8081' }, sn: { type: 'string', default: 'SIM0001' },
    pins: { type: 'string', default: '1001' }, every: { type: 'string', default: '0' }, help: { type: 'boolean', short: 'h' },
  },
});
if (v.help) {
  console.log('Options: --url <gateway ADMS address> --sn <serial> --pins <a,b> --every <seconds, 0 = once>');
  process.exit(0);
}

const base = v.url.replace(/\/$/, '');
const sn = encodeURIComponent(v.sn);
const pins = v.pins.split(',').map((p) => p.trim()).filter(Boolean);
const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
const two = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

async function call(path, body) {
  try {
    const res = await fetch(`${base}${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'text/plain' }, body });
    const text = await res.text();
    console.log(`${body === undefined ? 'GET' : 'POST'} ${path} -> ${res.status} ${text.split('\n')[0]}`);
    return { ok: res.ok, text };
  } catch {
    console.log(`${path} -> gateway unreachable`);
    return { ok: false, text: '' };
  }
}

async function until(path, body) {
  for (;;) {
    const answer = await call(path, body);
    if (answer.ok) return answer;
    await wait(5);
  }
}

await until(`/iclock/cdata?SN=${sn}&options=all`);
let state = 0; // 0 = check in, 1 = check out
let number = 0;
do {
  const at = stamp(new Date());
  const body = pins.map((pin) => `${pin}\t${at}\t${state}\t1\t0`).join('\n') + '\n';
  number += pins.length;
  await until(`/iclock/cdata?SN=${sn}&table=ATTLOG&Stamp=${number}`, body);
  await call(`/iclock/getrequest?SN=${sn}`);
  state = 1 - state;
  if (Number(v.every) > 0) await wait(Number(v.every));
} while (Number(v.every) > 0);

// Durable store-and-forward queue: append-only JSONL, fsynced before the terminal is acknowledged.
// One process per data directory.
import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { Punch } from './parser.ts';

export interface Batch { id: string; serial: string; receivedAt: string; punches: Punch[] }
type Entry = ({ t: 'batch' } & Batch) | { t: 'ack'; id: string };

export const BATCH_SIZE = 200;
const COMPACT_AFTER = 500;

export function writeDurably(file: string, data: string | Buffer, flags: 'a' | 'w') {
  const fd = openSync(file, flags, 0o600);
  try {
    const buffer = Buffer.from(data);
    for (let done = 0; done < buffer.length;) done += writeSync(fd, buffer, done);
    fsyncSync(fd);
  } finally { closeSync(fd); }
}

/** Write to a temporary file, then rename: readers see the old content or the new, never half. */
export function replaceFile(file: string, data: string | Buffer) {
  writeDurably(`${file}.tmp`, data, 'w');
  renameSync(`${file}.tmp`, file);
  if (process.platform !== 'win32') {
    const dir = openSync(dirname(file), 'r');
    try { fsyncSync(dir); } finally { closeSync(dir); }
  }
}

export class Queue {
  private readonly file: string;
  private readonly batches = new Map<string, Batch>();
  private acked = 0;
  private broken = false;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = join(dir, 'queue.jsonl');
    if (existsSync(this.file)) {
      for (const line of readFileSync(this.file, 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const entry = JSON.parse(line) as Entry;
          if (entry.t === 'ack') this.batches.delete(entry.id);
          else if (entry.t === 'batch' && Array.isArray(entry.punches)) {
            const { t: _t, ...batch } = entry;
            this.batches.set(batch.id, batch);
          } else throw new Error('unknown entry');
        } catch {
          // A torn last line after a power cut was never acknowledged, so the terminal resends it. Keep it for inspection.
          appendFileSync(`${this.file}.corrupt`, `${line}\n`, { mode: 0o600 });
        }
      }
    }
    this.compact();
  }

  get size() { return this.batches.size; }
  pending(): Batch[] { return [...this.batches.values()]; }

  /** Throws when the disk write fails; the caller must then not acknowledge the terminal. */
  add(serial: string, punches: Punch[], now = new Date()): Batch[] {
    const added: Batch[] = [];
    for (let i = 0; i < punches.length; i += BATCH_SIZE) {
      added.push({ id: randomUUID(), serial, receivedAt: now.toISOString(), punches: punches.slice(i, i + BATCH_SIZE) });
    }
    if (!added.length) return added;
    this.append(added.map((b) => ({ t: 'batch' as const, ...b })));
    for (const b of added) this.batches.set(b.id, b);
    return added;
  }

  ack(id: string) {
    if (!this.batches.has(id)) return;
    this.append([{ t: 'ack', id }]);
    this.batches.delete(id);
    if (++this.acked >= COMPACT_AFTER) this.compact();
  }

  private append(entries: Entry[]) {
    // After a failed write the file may end in half a line; rewrite it before adding more.
    if (this.broken) this.compact();
    try {
      writeDurably(this.file, entries.map((e) => `${JSON.stringify(e)}\n`).join(''), 'a');
    } catch (error) {
      this.broken = true;
      throw error;
    }
  }

  private compact() {
    replaceFile(this.file, this.pending().map((b) => `${JSON.stringify({ t: 'batch', ...b })}\n`).join(''));
    this.acked = 0;
    this.broken = false;
  }
}

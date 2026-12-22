import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import ffmpeg from 'ffmpeg-static';
import { backoff, splitFrames } from './urls.ts';

const bin = ffmpeg as unknown as string;

/** One ffmpeg process per camera, shared by all viewers. Emits frame, up, down. */
export class Stream extends EventEmitter {
  private child?: ChildProcess;
  private retry?: NodeJS.Timeout;
  private watch?: NodeJS.Timeout;
  private attempt = 0;
  private users = 0;
  private up = false;
  unauthorized = false;
  latest?: { jpeg: Buffer; at: number };
  constructor(private url: string) { super(); this.setMaxListeners(50); }

  acquire() {
    if (this.users++ === 0) this.start();
    let held = true;
    return () => { if (held) { held = false; if (--this.users === 0) this.stop(); } };
  }
  private start() {
    const input = this.url.startsWith('rtsp') ? ['-rtsp_transport', 'tcp'] : [];
    const child = spawn(bin, ['-loglevel', 'error', '-protocol_whitelist', 'rtp,udp,tcp,tls,rtsp,rtsps,http,https,crypto',
      ...input, '-i', this.url, '-an', '-r', '5', '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.child = child;
    let buffer: Buffer = Buffer.alloc(0);
    const arm = () => { clearTimeout(this.watch); this.watch = setTimeout(() => child.kill('SIGKILL'), 10_000); };
    arm();
    child.stdout!.on('data', (chunk: Buffer) => {
      const { frames, rest } = splitFrames(Buffer.concat([buffer, chunk]));
      buffer = rest.length > 8_000_000 ? Buffer.alloc(0) : Buffer.from(rest);
      for (const jpeg of frames) {
        arm();
        this.attempt = 0;
        this.latest = { jpeg, at: Date.now() };
        if (!this.up) { this.up = true; this.emit('up'); }
        this.emit('frame', jpeg);
      }
    });
    // stderr can contain the password, so it is inspected and never logged
    child.stderr!.on('data', (d: Buffer) => { if (/401|Unauthorized/.test(d.toString())) this.unauthorized = true; });
    child.on('error', () => undefined);
    child.on('close', () => {
      if (this.child !== child) return;
      clearTimeout(this.watch);
      const wait = backoff(this.attempt++);
      if (this.attempt > 1 && this.up) { this.up = false; this.emit('down'); }
      this.retry = setTimeout(() => this.start(), wait);
    });
  }
  stop() {
    clearTimeout(this.retry); clearTimeout(this.watch);
    const child = this.child; this.child = undefined; child?.kill('SIGKILL');
    this.users = 0; this.up = false;
  }
  async snapshot(ms = 8000): Promise<Buffer | undefined> {
    if (this.latest && Date.now() - this.latest.at < 2000) return this.latest.jpeg;
    const release = this.acquire();
    try {
      return await new Promise((resolve) => {
        const done = (jpeg?: Buffer) => { clearTimeout(timer); this.off('frame', done); resolve(jpeg); };
        const timer = setTimeout(done, ms);
        this.on('frame', done);
      });
    } finally { release(); }
  }
}

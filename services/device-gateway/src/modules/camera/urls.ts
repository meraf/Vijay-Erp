export function cameraUrl(raw: string, username = '', password = ''): string {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('invalid_url'); }
  if (!['rtsp:', 'rtsps:', 'http:', 'https:'].includes(url.protocol)) throw new Error('invalid_url');
  if (username) { url.username = encodeURIComponent(username); url.password = encodeURIComponent(password); }
  return url.href;
}

/** Splits an ffmpeg byte stream into whole JPEG frames. */
export function splitFrames(buffer: Buffer): { frames: Buffer[]; rest: Buffer } {
  const frames: Buffer[] = [];
  let rest = buffer;
  for (;;) {
    const start = rest.indexOf(Buffer.from([0xff, 0xd8]));
    if (start < 0) return { frames, rest: rest.subarray(-1) };
    const end = rest.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
    if (end < 0) return { frames, rest: rest.subarray(start) };
    frames.push(rest.subarray(start, end + 2));
    rest = rest.subarray(end + 2);
  }
}

export const backoff = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);

export type CameraState = 'unassigned' | 'connecting' | 'connected' | 'reconnecting' | 'lost';
export type CameraEvent = 'assigned' | 'stream_ok' | 'stream_failed' | 'device_gone' | 'device_back' | 'cleared';
export interface Link { state: CameraState; attempt: number }

export const MAX_ATTEMPTS = 6;
export const backoffMs = (attempt: number) => Math.min(30_000, 500 * 2 ** attempt);

export function nextLink(link: Link, event: CameraEvent): Link {
  if (event === 'cleared') return { state: 'unassigned', attempt: 0 };
  if (event === 'assigned') return { state: 'connecting', attempt: 0 };
  if (link.state === 'unassigned') return link;
  if (event === 'stream_ok') return { state: 'connected', attempt: 0 };
  if (event === 'device_gone') return { state: 'lost', attempt: link.attempt };
  if (event === 'device_back') return { state: 'connecting', attempt: 0 };
  if (link.state === 'lost') return link;
  const attempt = link.attempt + 1;
  return { state: attempt >= MAX_ATTEMPTS ? 'lost' : 'reconnecting', attempt };
}

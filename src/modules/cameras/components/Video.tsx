'use client';
import { useEffect, useRef } from 'react';
export function Video({ stream, url, label }: { stream?: MediaStream; url?: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  // Network cameras have no MediaStream: their MJPEG address is shown as an image.
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt={label} className="aspect-video w-full rounded-md bg-black object-contain" />;
  return <video ref={ref} autoPlay muted playsInline aria-label={label} className="aspect-video w-full rounded-md bg-black object-contain" />;
}

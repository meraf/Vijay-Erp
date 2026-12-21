'use client';
import { useEffect, useRef } from 'react';
export function Video({ stream, label }: { stream?: MediaStream; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return <video ref={ref} autoPlay muted playsInline aria-label={label} className="aspect-video w-full rounded-md bg-black object-contain" />;
}

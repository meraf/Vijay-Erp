'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { saveReading } from '@/adapters/ocr/persist';
import { newId } from '@/lib/ids';
import type { readCapture } from './index';

type Read = Awaited<ReturnType<typeof readCapture>>;
const field = 'min-h-11 w-full rounded-md border bg-transparent px-3';
const button = 'min-h-11 flex-1 rounded-md border px-4 font-medium disabled:opacity-50';

export function OcrVerifyCard({ image, evidenceId, read, onDone }: {
  image: Blob; evidenceId: string; read: Read; onDone: (value: string) => void;
}) {
  const t = useTranslations('ocr');
  const original = read.normalizedValue ?? read.rawText;
  const [url, setUrl] = useState('');
  const [zoom, setZoom] = useState(1);
  const [value, setValue] = useState(original);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const readingId = useRef('');
  const attempt = useRef({ body: '', id: '' });
  const changed = value.trim() !== original;

  useEffect(() => {
    const next = URL.createObjectURL(image);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      readingId.current ||= await saveReading(evidenceId, read);
      const body = JSON.stringify({
        readingId: readingId.current, status: changed ? 'overridden' : 'confirmed_as_read',
        confirmedValue: value.trim(), reason: changed ? reason.trim() : null,
      });
      if (attempt.current.body !== body) attempt.current = { body, id: newId() };
      const res = await fetch('/api/ocr/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-client-mutation-id': attempt.current.id }, body,
      });
      if (!res.ok) {
        const code = `errors.${(await res.json().catch(() => null))?.error?.code}`;
        setError(t.has(code) ? t(code) : t('verify.failed'));
        return;
      }
      setDone(true);
      onDone(value.trim());
    } catch {
      setError(t('verify.notSaved'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border p-3">
      <div className="max-h-72 overflow-auto rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL, next/image cannot optimise it */}
        {url && <img src={url} alt={t('verify.photo')} style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} />}
      </div>
      <button type="button" className={`${button} w-full`} onClick={() => setZoom((z) => (z >= 4 ? 1 : z * 2))}>{t('verify.zoom')}</button>
      <label className="block">{t('verify.value')}
        <input className={field} value={value} maxLength={100} required disabled={done} onChange={(e) => setValue(e.target.value)} />
      </label>
      <label className="block">{t('verify.confidence', { percent: Math.round(read.confidence * 100) })}
        <progress className="block w-full" max={1} value={read.confidence} />
      </label>
      {changed && (
        <label className="block">{t('verify.reason')}
          <input className={field} value={reason} minLength={3} maxLength={300} required disabled={done} onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <button className={`${button} w-full`} disabled={busy || done || !value.trim()}>
        {done ? t('verify.saved') : changed ? t('verify.override') : t('verify.confirm')}
      </button>
    </form>
  );
}

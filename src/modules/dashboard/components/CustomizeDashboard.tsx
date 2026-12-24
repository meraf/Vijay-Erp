'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';

export interface CustomItem { id: string; title: string; visible: boolean }
const btn = 'min-h-11 min-w-11 rounded-md border px-3 disabled:opacity-40';

export function CustomizeDashboard({ items }: { items: CustomItem[] }) {
  const t = useTranslations('dashboard.customize');
  const router = useRouter();
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const move = (i: number, step: number) => setList((old) => {
    const next = [...old];
    next.splice(i + step, 0, ...next.splice(i, 1));
    return next;
  });
  async function send(reset: boolean) {
    setBusy(true); setFailed(false);
    try {
      await apiFetch('/api/dashboard/layout', reset ? { method: 'DELETE' } : { method: 'PUT', body: { order: list.map((w) => w.id), hidden: list.filter((w) => !w.visible).map((w) => w.id) } });
      if (reset) window.location.reload(); else router.refresh();
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  return (
    <details className="rounded-md border p-2">
      <summary className="min-h-11 cursor-pointer content-center font-medium">{t('title')}</summary>
      <ul className="flex flex-col gap-2">
        {list.map((w, i) => (
          <li key={w.id} className="flex items-center gap-2">
            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 break-words">
              <input type="checkbox" className="size-5" checked={w.visible} onChange={() => setList(list.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)))} />
              {w.title}
            </label>
            <button type="button" className={btn} aria-label={`${t('up')}: ${w.title}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden className="size-4" /></button>
            <button type="button" className={btn} aria-label={`${t('down')}: ${w.title}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden className="size-4" /></button>
          </li>
        ))}
      </ul>
      {failed ? <p role="alert" className="text-danger">{t('failed')}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={busy} onClick={() => send(false)}>{t('save')}</button>
        <button type="button" className={btn} disabled={busy} onClick={() => send(true)}>{t('reset')}</button>
      </div>
    </details>
  );
}

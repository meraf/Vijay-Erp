'use client';

import { RefreshCw, ScanText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { readImage, type OcrKind } from '@/adapters/ocr';
import { checkWorker, WorkerError, type WorkerHealth } from '@/adapters/ocr/worker';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, FileDropzone, PageHeader, SegmentedControl, Spinner, StatusPill } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { loadOcrConfig, type OcrClientConfig } from '../client';
import { fitWithin, ocrErrorKey } from '../lib/lab';

type Read = Awaited<ReturnType<typeof readImage>> & { ms: number };
const TONE = { ok: 'success', unauthorized: 'danger', unreachable: 'danger', not_configured: 'neutral' } as const;
const LANGUAGE: Record<string, string> = { hi: 'hin', am: 'amh' };

/** Phone photos are far larger than a server request may be: scale down and re-encode as JPEG. */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height, 1920);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.9));
}

export function OcrLab() {
  const t = useTranslations('ocr');
  const locale = useLocale();
  const [config, setConfig] = useState<OcrClientConfig | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  const [health, setHealth] = useState<WorkerHealth | null>(null);
  const [driver, setDriver] = useState<'browser' | 'worker'>('browser');
  const [kind, setKind] = useState<OcrKind>('plate');
  const [language, setLanguage] = useState(LANGUAGE[locale] ?? 'eng');
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [result, setResult] = useState<Read | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async (cfg: OcrClientConfig) => {
    setHealth(null);
    try {
      // In direct mode the question is whether this workstation reaches the worker.
      setHealth(cfg.workerAccess === 'browser' && cfg.workerUrl
        ? await checkWorker(cfg.workerUrl, cfg.workerToken)
        : await apiFetch<WorkerHealth>('/api/ocr/health'));
    } catch {
      setHealth({ status: 'unreachable' });
    }
  }, []);

  const load = useCallback(() => {
    setConfigFailed(false);
    loadOcrConfig().then(
      (cfg) => { setConfig(cfg); setDriver(cfg.workerConfigured ? cfg.driver : 'browser'); void check(cfg); },
      () => {
        // Offline: the settings cannot be fetched, so this device reads.
        if (!navigator.onLine) setConfig({ driver: 'browser', workerAccess: 'server', workerConfigured: false });
        else setConfigFailed(true);
      },
    );
  }, [check]);
  useEffect(load, [load]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  const choose = async ([file]: File[]) => {
    setResult(null);
    setError(null);
    try {
      const blob = await toJpeg(file!);
      setImage({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setImage(null);
      setError('errors.image_unreadable');
    }
  };

  const run = async () => {
    if (!image || !config) return;
    setBusy(true);
    setResult(null);
    setError(null);
    const started = performance.now();
    try {
      const hints = driver === 'worker' && kind === 'text' ? { language } : undefined;
      const read = await readImage({ image: image.blob, kind, hints }, { ...config, driver });
      setResult({ ...read, ms: Math.round(performance.now() - started) });
    } catch (e) {
      setError(ocrErrorKey(e instanceof WorkerError ? e.code : null));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setResult(null); setError(null); };
  const box = result?.candidates[0]?.bbox;

  if (configFailed) {
    return (
      <EmptyState icon={<ScanText />} title={t('lab.loadFailed')} action={<Button onClick={load}>{t('lab.retry')}</Button>} />
    );
  }
  if (!config) return <div className="flex justify-center p-10"><Spinner size="lg" /></div>;

  return (
    <div className="space-y-4">
      <PageHeader title={t('lab.title')} description={t('lab.description')} />

      <Card>
        <CardHeader><CardTitle as="h2">{t('lab.status')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid gap-3 sm:grid-cols-3">
            <div><dt className="text-sm text-muted-foreground">{t('lab.configured')}</dt><dd className="font-semibold">{t(`lab.drivers.${config.driver}`)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">{t('lab.access')}</dt><dd className="font-semibold">{t(`lab.accessModes.${config.workerAccess}`)}</dd></div>
            <div>
              <dt className="text-sm text-muted-foreground">{t('lab.worker')}</dt>
              <dd aria-live="polite">{health ? <StatusPill tone={TONE[health.status]}>{t(`lab.health.${health.status}`)}</StatusPill> : <Spinner size="sm" />}</dd>
            </div>
          </dl>
          {health?.engine ? <p className="break-words text-sm">{t('lab.engine', { engine: `${health.engine} ${health.engineVersion}`, ms: String(health.ms ?? 0) })}</p> : null}
          {health && health.status !== 'ok' ? <p className="text-sm text-muted-foreground">{t(`lab.hints.${health.status}`)}</p> : null}
          <Button variant="secondary" onClick={() => void check(config)} disabled={!health}>
            <RefreshCw className="size-5" aria-hidden="true" />{t('lab.checkAgain')}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2">{t('lab.test')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <SegmentedControl aria-label={t('lab.driver')} value={driver} disabled={busy}
            onValueChange={(v) => { setDriver(v as 'browser' | 'worker'); reset(); }}
            options={[{ value: 'browser', label: t('lab.drivers.browser') }, { value: 'worker', label: t('lab.drivers.worker'), disabled: !config.workerConfigured }]} />
          <SegmentedControl aria-label={t('lab.kind')} value={kind} disabled={busy}
            onValueChange={(v) => { setKind(v as OcrKind); reset(); }}
            options={(['plate', 'weight', 'text'] as const).map((k) => ({ value: k, label: t(`lab.kinds.${k}`) }))} />
          {driver === 'worker' && kind === 'text' ? (
            <SegmentedControl size="md" aria-label={t('lab.language')} value={language} onValueChange={setLanguage} disabled={busy}
              options={(['eng', 'hin', 'amh'] as const).map((l) => ({ value: l, label: t(`lab.languages.${l}`) }))} />
          ) : null}
          <FileDropzone accept={['image/jpeg', 'image/png']} maxSizeBytes={20 * 1024 * 1024} capture="environment" disabled={busy} onFiles={(f) => void choose(f)} />

          {image ? (
            <div className="relative mx-auto w-fit max-w-full">
              {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
              <img src={image.url} alt={t('verify.photo')} className="max-h-96 max-w-full rounded-lg border border-border" />
              {box ? (
                <span aria-hidden="true" className="pointer-events-none absolute rounded border-2 border-primary"
                  style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />
              ) : null}
            </div>
          ) : <p className="text-sm text-muted-foreground">{t('lab.noPhoto')}</p>}

          <Button fullWidth size="lg" onClick={() => void run()} loading={busy} disabled={!image}>{t('lab.read')}</Button>

          {error ? <p role="alert" className="rounded-lg bg-danger-soft p-3 font-semibold text-danger">{t(error)}</p> : null}

          {result ? (
            <div className="space-y-3 border-t border-border pt-4" aria-live="polite">
              {result.candidates.length === 0 ? <p>{t('lab.nothing')}</p> : (
                <>
                  <p className="break-all text-3xl font-bold">{result.normalizedValue ?? result.rawText}</p>
                  <p className="text-sm">{t('verify.confidence', { percent: String(Math.round(result.confidence * 100)) })}</p>
                  <ul className="divide-y divide-border rounded-lg border border-border" aria-label={t('lab.candidates')}>
                    {result.candidates.map((c, i) => (
                      <li key={`${i}-${c.text}`} className="flex justify-between gap-3 p-3">
                        <span className="break-all font-mono">{c.text}{c.sources ? <span className="block text-sm text-muted-foreground">{c.sources.join(' + ')}</span> : null}</span>
                        <span className="shrink-0 tabular-nums">{Math.round(c.confidence * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="break-words text-sm text-muted-foreground">{t('lab.engine', { engine: `${result.engine} ${result.engineVersion}`, ms: String(result.ms) })}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

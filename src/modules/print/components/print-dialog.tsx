'use client';

import { Download, ExternalLink, FileText, Printer } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { ApiError, apiFetch } from '@/lib/api/client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, SegmentedControl, Select, Spinner, toast } from '@/components/ui';
import {
  buildPdfUrl, canPreviewPdf, fileNameFromDisposition, parseStoredChoice, resolveChoice, storageKey, copiesHelpKey,
  type DialogLocale, type DialogPaper, type PrintChoice, type PrintDefaults,
} from '../lib/dialog-logic';
import { PRINT_LOCALES, type PrintAuditInput } from '../lib/schemas';

export interface PrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already translated document title. */
  title: string;
  /** Endpoint that answers with the PDF and understands `?locale=&copies=&paper=&disposition=` (see `printQuerySchema`). */
  documentUrl: string;
  entityType: string;
  entityId: string;
  /** Used for Download when the server sends no file name. */
  fileName?: string;
  /** Needed to remember the last choice per user. */
  userId: string;
  /** Called after a print, download or open is recorded, so the caller can ask for a freshly rendered (watermarked) copy. */
  onIssued?: () => void;
  /** Translated names of the first and second copy, for documents that are not the driver's and the office's. */
  copyNames?: [string, string];
}

type Mode = PrintAuditInput['mode'];
const FALLBACK_DEFAULTS: PrintDefaults = { copies: 1, paper: 'A4', documentLocale: 'ui' };

async function fetchPdf(url: string, signal?: AbortSignal): Promise<{ blob: Blob; fileName: string | null }> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network_error');
  }
  if (!response.ok) {
    let code = 'server_error';
    let params: Record<string, unknown> = {};
    try {
      const body = (await response.json()) as { error?: { code?: string; params?: Record<string, unknown> } };
      code = body.error?.code ?? code;
      params = body.error?.params ?? {};
    } catch { /* not JSON */ }
    throw new ApiError(code, params, response.status);
  }
  const blob = await response.blob();
  return { blob, fileName: response.headers.has('Content-Disposition') ? fileNameFromDisposition(response.headers.get('Content-Disposition'), '') || null : null };
}

export function PrintDialog({ open, onOpenChange, title, documentUrl, entityType, entityId, fileName = 'document.pdf', userId, onIssued, copyNames }: PrintDialogProps) {
  const t = useTranslations('print');
  const tl = useTranslations('lang');
  const uiLocale = useLocale();
  const errorText = useApiErrorText();
  const [choice, setChoice] = useState<PrintChoice | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [showFrame, setShowFrame] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const urlRef = useRef<string | null>(null);

  // Start from the user's last choice, then the Settings defaults.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const stored = parseStoredChoice(typeof window === 'undefined' ? null : window.localStorage.getItem(storageKey(userId)));
    setShowFrame(canPreviewPdf(typeof navigator === 'undefined' ? undefined : navigator));
    apiFetch<PrintDefaults>('/api/print/defaults')
      .catch(() => FALLBACK_DEFAULTS)
      .then((defaults) => { if (!cancelled) setChoice(resolveChoice(stored, defaults, uiLocale)); });
    return () => { cancelled = true; };
  }, [open, userId, uiLocale]);

  const revoke = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreviewUrl(null);
  }, []);

  // Live preview: render again whenever the choice changes.
  useEffect(() => {
    if (!open || !choice) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setPreviewUrl(null); // never print a copy rendered for an earlier choice
    const timer = window.setTimeout(() => {
      fetchPdf(buildPdfUrl(documentUrl, choice), controller.signal)
        .then(({ blob }) => {
          if (controller.signal.aborted) return;
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = URL.createObjectURL(blob);
          setPreviewUrl(urlRef.current);
        })
        .catch((e: unknown) => { if (!controller.signal.aborted) setError(errorText(e).message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open, choice, documentUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!open) revoke(); }, [open, revoke]);
  useEffect(() => revoke, [revoke]);

  const update = (patch: Partial<PrintChoice>) => {
    setChoice((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      try { window.localStorage.setItem(storageKey(userId), JSON.stringify(next)); } catch { /* private mode: the choice is just not remembered */ }
      return next;
    });
  };

  const audit = async (mode: Mode) => {
    if (!choice) return;
    try {
      await apiFetch('/api/print/audit', { method: 'POST', mutationId: true, body: { entityType, entityId, copies: choice.copies, locale: choice.locale, mode } satisfies PrintAuditInput });
    } catch (e) {
      toast({ title: t('dialog.auditFailed'), description: errorText(e).message, tone: 'warning' });
    }
  };

  const withBlob = async (mode: Mode, action: (blobUrl: string, name: string) => void) => {
    if (!choice) return;
    setBusy(mode);
    try {
      let url = previewUrl;
      let name = fileName;
      if (mode === 'download' || !url) {
        const result = await fetchPdf(buildPdfUrl(documentUrl, choice, mode === 'download' ? 'attachment' : 'inline'));
        url = URL.createObjectURL(result.blob);
        name = result.fileName ?? fileName;
        action(url, name);
        window.setTimeout(() => URL.revokeObjectURL(url!), 60_000);
      } else {
        action(url, name);
      }
      await audit(mode);
      onIssued?.();
    } catch (e) {
      toast({ title: t('dialog.failed'), description: errorText(e).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const print = () => withBlob('print', (blobUrl) => {
    const frame = iframeRef.current;
    if (frame?.contentWindow && showFrame) {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); return; } catch { /* fall through to a new window */ }
    }
    const popup = window.open(blobUrl, '_blank');
    if (!popup) toast({ title: t('dialog.popupBlocked'), tone: 'warning' });
    else popup.addEventListener('load', () => popup.print());
  });

  const download = () => withBlob('download', (blobUrl, name) => {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  const openTab = () => withBlob('open', (blobUrl) => {
    if (!window.open(blobUrl, '_blank')) toast({ title: t('dialog.popupBlocked'), tone: 'warning' });
  });

  const localeOptions = PRINT_LOCALES.map((value) => ({ value, label: tl(`names.${value}` as never) }));
  const paperOptions: { value: DialogPaper; label: string }[] = [{ value: 'A4', label: t('paper.A4') }, { value: 'LETTER', label: t('paper.Letter') }];
  const disabled = !choice || busy !== null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>{t('dialog.title', { title })}</DialogTitle>
          <DialogDescription>{t('dialog.description')}</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-5 lg:grid-cols-[20rem_1fr]">
          <div className="flex flex-col gap-4">
            <FormField label={t('dialog.copies')} hint={!choice ? undefined : !copyNames ? t(copiesHelpKey(choice.copies)) : choice.copies === 2 ? copyNames.join(' + ') : copyNames[0]}>
              <SegmentedControl
                value={choice ? String(choice.copies) : undefined}
                onValueChange={(v) => update({ copies: v === '2' ? 2 : 1 })}
                disabled={!choice}
                aria-label={t('dialog.copies')}
                options={[{ value: '1', label: t('copies.one') }, { value: '2', label: t('copies.two') }]}
              />
            </FormField>
            <FormField label={t('dialog.language')} hint={t('dialog.languageHint')}>
              <Select value={choice?.locale} onValueChange={(v) => update({ locale: v as DialogLocale })} options={localeOptions} disabled={!choice} />
            </FormField>
            <FormField label={t('dialog.paper')}>
              <Select value={choice?.paper} onValueChange={(v) => update({ paper: v as DialogPaper })} options={paperOptions} disabled={!choice} />
            </FormField>
            {choice?.copies === 2 ? (
              <p className="rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground">{t('dialog.copyLabels', { first: copyNames?.[0] ?? t('copyLabels.driver'), second: copyNames?.[1] ?? t('copyLabels.office') })}</p>
            ) : null}
          </div>
          <div className="flex min-h-64 flex-col overflow-hidden rounded-lg border border-border bg-muted" aria-live="polite">
            {loading || !choice ? (
              <div className="grid flex-1 place-items-center gap-2 p-6 text-muted-foreground"><Spinner /><span>{t('dialog.previewLoading')}</span></div>
            ) : error ? (
              <div className="grid flex-1 place-items-center p-6 text-center text-danger" role="alert">{error}</div>
            ) : previewUrl && showFrame ? (
              <iframe ref={iframeRef} src={previewUrl} title={t('dialog.previewTitle', { title })} className="h-[55dvh] w-full flex-1 bg-white" />
            ) : previewUrl ? (
              <div className="grid flex-1 place-items-center gap-3 p-6 text-center">
                <FileText className="size-10 text-muted-foreground" aria-hidden />
                <p className="text-muted-foreground">{t('dialog.noInlinePreview')}</p>
                <Button variant="secondary" onClick={openTab} loading={busy === 'open'} disabled={disabled}>{t('dialog.openPreview')}</Button>
              </div>
            ) : null}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t('dialog.close')}</Button>
          <Button variant="secondary" onClick={openTab} loading={busy === 'open'} disabled={disabled}><ExternalLink className="size-5" aria-hidden />{t('dialog.openTab')}</Button>
          <Button variant="secondary" onClick={download} loading={busy === 'download'} disabled={disabled}><Download className="size-5" aria-hidden />{t('dialog.download')}</Button>
          <Button onClick={print} loading={busy === 'print'} disabled={disabled || (loading && showFrame)}><Printer className="size-5" aria-hidden />{t('dialog.print')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

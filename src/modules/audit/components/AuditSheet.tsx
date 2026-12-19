'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Badge, Button, KeyValueGrid, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui';
import { actionLabel } from '../lib/action-name';
import { diffJson, formatValue, leafName, type DiffKind } from '../lib/diff';
import type { AuditRow } from './audit-client';

const TONE: Record<DiffKind, 'success' | 'danger' | 'accent'> = { added: 'success', removed: 'danger', changed: 'accent' };

/** One audit row: who, when, what, the changed fields (before / after) and the raw snapshots. */
export function AuditSheet({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  const t = useTranslations('audit');
  const common = useTranslations('common.actions');
  const format = useFormatter();
  const changes = row ? diffJson(row.before, row.after) : [];
  const field = (path: string) => {
    const leaf = leafName(path);
    if (!leaf) return t('sheet.whole');
    const label = t.has(`fields.${leaf}` as never) ? t(`fields.${leaf}` as never) : leaf;
    return path.endsWith(leaf) ? `${path.slice(0, path.length - leaf.length)}${label}` : path;
  };
  const value = (v: unknown) => { const text = formatValue(v); return text === '' ? <span className="text-muted-foreground">{t('sheet.empty')}</span> : <span className="break-words font-mono text-sm">{text}</span>; };
  const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v, null, 2));

  return (
    <Sheet open={row !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent>
        {row ? (
          <>
            <SheetHeader>
              <SheetTitle className="break-words">{actionLabel(t, row.action)}</SheetTitle>
              <SheetDescription>{t('sheet.description', { number: row.seq })}</SheetDescription>
            </SheetHeader>
            <SheetBody className="flex flex-col gap-5">
              <KeyValueGrid
                columns={1}
                items={[
                  { label: t('sheet.when'), value: format.dateTime(new Date(row.at), { dateStyle: 'long', timeStyle: 'medium' }) },
                  { label: t('columns.action'), value: <span className="break-all font-mono text-sm">{row.action}</span> },
                  { label: t('sheet.user'), value: row.actorUserId ? row.actorLabel : t('system', { name: row.actorLabel }) },
                  { label: t('sheet.entity'), value: <span className="break-all">{row.entityType}{row.entityId ? ` · ${row.entityId}` : ''}</span> },
                  { label: t('sheet.reason'), value: row.reason, wide: true },
                  { label: t('sheet.ip'), value: row.ip },
                  { label: t('sheet.hash'), value: <span className="break-all font-mono text-xs">{row.rowHash}</span>, wide: true },
                ]}
              />
              <section aria-labelledby="audit-changes" className="flex flex-col gap-2">
                <h3 id="audit-changes" className="text-base font-semibold">{t('sheet.changes')}</h3>
                {changes.length === 0 ? <p className="text-sm text-muted-foreground">{t('sheet.noChanges')}</p> : (
                  <ul className="flex flex-col gap-2">
                    {changes.map((c) => (
                      <li key={`${c.path}:${c.kind}`} className="rounded-lg border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="break-words font-medium">{field(c.path)}</span>
                          <Badge tone={TONE[c.kind]}>{t(`sheet.kind.${c.kind}`)}</Badge>
                        </div>
                        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-md bg-danger-soft px-2 py-1.5"><dt className="text-xs text-muted-foreground">{t('sheet.before')}</dt><dd>{value(c.before)}</dd></div>
                          <div className="rounded-md bg-success-soft px-2 py-1.5"><dt className="text-xs text-muted-foreground">{t('sheet.after')}</dt><dd>{value(c.after)}</dd></div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {[['summary', row.summary], ['before', row.before], ['after', row.after]].map(([key, data]) => {
                const text = json(data);
                return text ? (
                  <details key={key as string} className="rounded-lg border border-border">
                    <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-medium">{t(`sheet.raw.${key as 'summary' | 'before' | 'after'}`)}</summary>
                    <pre dir="ltr" className="max-h-72 overflow-auto whitespace-pre-wrap break-all border-t border-border p-3 text-xs">{text}</pre>
                  </details>
                ) : null;
              })}
            </SheetBody>
            <SheetFooter><Button variant="secondary" onClick={onClose}>{common('close')}</Button></SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

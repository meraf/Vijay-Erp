'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, DataTable, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, KeyValueGrid, SearchInput, StatusPill } from '@/components/ui';
import { compareSteps, delta } from '../lib/diff';
import type { RunDetail, RunLine } from '../lib/types';
import { useFormats } from './run-shared';

/** Totals, one row per employee with the change since the previous run, and a drill-down per component. */
export function RunReview({ detail }: { detail: RunDetail }) {
  const t = useTranslations('payroll');
  const f = useFormats(detail.config);
  const places = detail.config.places;
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const run = detail.run!;
  const change = (l: RunLine) => (l.previous ? delta(l.net, l.previous.net, places) : null);
  const rows = detail.lines.filter((l) => `${l.code} ${f.name(l.names)}`.toLowerCase().includes(search.trim().toLowerCase()));
  const open = detail.lines.find((l) => l.employeeId === openId);
  const flags = (l: RunLine) => l.flags.map((x) => <StatusPill key={x} tone="warning">{t(`lineFlags.${x}`)}</StatusPill>);

  return (
    <section className="space-y-3" aria-labelledby="review-title">
      <h2 id="review-title" className="text-lg font-semibold">{t('review')}</h2>
      <KeyValueGrid columns={3} items={[
        { label: t('employees'), value: run.totals.employees },
        { label: t('gross'), value: f.money(run.totals.gross) },
        { label: t('deductions'), value: f.money(run.totals.deductions) },
        { label: t('employerCost'), value: f.money(run.totals.employer) },
        { label: t('net'), value: f.money(run.totals.net) },
        { label: t('change'), value: detail.previous ? f.money(delta(run.totals.net, detail.previous.net, places), true) : '' },
      ]} />
      <p className="text-sm text-muted-foreground">{detail.previous ? t('comparedWith', { number: detail.previous.number }) : t('noPrevious')}</p>
      <SearchInput value={search} onValueChange={setSearch} label={t('search')} />
      <DataTable<RunLine>
        label={t('review')}
        rows={rows}
        getRowId={(l) => l.employeeId}
        onRowClick={(l) => setOpenId(l.employeeId)}
        columns={[
          { id: 'employee', header: t('employee'), accessor: (l) => l.code, sortable: true, mobile: 'title', cell: (l) => `${l.code} ${f.name(l.names)}` },
          { id: 'gross', header: t('gross'), accessor: (l) => l.gross, sortType: 'decimal', sortable: true, align: 'end', cell: (l) => f.money(l.gross) },
          { id: 'deductions', header: t('deductions'), accessor: (l) => l.deductions, sortType: 'decimal', sortable: true, align: 'end', cell: (l) => f.money(l.deductions) },
          { id: 'net', header: t('net'), accessor: (l) => l.net, sortType: 'decimal', sortable: true, align: 'end', cell: (l) => f.money(l.net) },
          { id: 'previous', header: t('previousNet'), accessor: (l) => l.previous?.net ?? null, sortType: 'decimal', align: 'end', cell: (l) => f.money(l.previous?.net) },
          { id: 'change', header: t('change'), accessor: change, sortType: 'decimal', sortable: true, align: 'end', cell: (l) => f.money(change(l), true) },
          { id: 'notes', header: t('notes'), cell: (l) => <span className="inline-flex flex-wrap gap-1">{flags(l)}</span> },
        ]}
        rowActions={(l) => <Button variant="outline" onClick={() => setOpenId(l.employeeId)}>{t('open')}</Button>}
      />
      {detail.previous && detail.previous.removed.length ? (
        <div className="space-y-1">
          <h3 className="font-semibold">{t('removedTitle')}</h3>
          <ul>{detail.previous.removed.map((p) => <li key={p.employeeId}>{p.code} {f.name(p.names)} · {f.money(p.net)}</li>)}</ul>
        </div>
      ) : null}
      {open ? <LineDialog line={open} detail={detail} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

function LineDialog({ line, detail, onClose }: { line: RunLine; detail: RunDetail; onClose: () => void }) {
  const t = useTranslations('payroll');
  const f = useFormats(detail.config);
  const component = (key: string) => (key === 'other' ? t('otherEarning') : f.name(line.componentNames[key]) || key);
  const label = (key: string) => (key.startsWith('adj:') ? t('adjustmentOf', { component: component(key.slice(4)) }) : component(key));
  const kindOf = (key: string) => {
    const match = (s: { key: string; adjusts?: string }) => (s.adjusts ? `adj:${s.adjusts}` : s.key) === key;
    return (line.steps.find(match) ?? line.previous?.steps.find(match))?.kind;
  };
  const rows = compareSteps(line.steps, line.previous?.steps ?? [], detail.config.places);
  const a = line.attendance;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{line.code} {f.name(line.names)}</DialogTitle></DialogHeader>
        <DialogBody className="space-y-4">
          <KeyValueGrid columns={3} items={[
            { label: t('payableDays'), value: f.number(a.payableDays, 0) },
            { label: t('periodDays'), value: f.number(a.periodDays, 0) },
            { label: t('regularHours'), value: f.number(a.regular / 60) },
            { label: t('overtimeHours'), value: f.number(a.overtime / 60) },
            { label: t('nightHours'), value: f.number(a.night / 60) },
            { label: t('net'), value: f.money(line.net) },
          ]} />
          <ul className="divide-y">
            {rows.map((r) => {
              const kind = kindOf(r.key);
              return (
                <li key={r.key} className="py-2">
                  <p className="font-semibold">{label(r.key)}{kind ? <span className="ms-2 text-sm font-normal text-muted-foreground">{t(`kinds.${kind}`)}</span> : null}</p>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div><dt className="text-muted-foreground">{t('amount')}</dt><dd className="tabular-nums">{f.money(r.amount)}</dd></div>
                    <div><dt className="text-muted-foreground">{t('previousAmount')}</dt><dd className="tabular-nums">{line.previous ? f.money(r.previous) : '—'}</dd></div>
                    <div><dt className="text-muted-foreground">{t('change')}</dt><dd className="tabular-nums">{line.previous ? f.money(r.change, true) : '—'}</dd></div>
                  </dl>
                  {line.steps.filter((s) => s.reason && `adj:${s.adjusts}` === r.key).map((s) => (
                    <p key={s.key} className="text-sm text-muted-foreground">{f.money(s.amount, true)} · {s.reason}</p>
                  ))}
                </li>
              );
            })}
          </ul>
        </DialogBody>
        <DialogFooter><Button variant="outline" onClick={onClose}>{t('close')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

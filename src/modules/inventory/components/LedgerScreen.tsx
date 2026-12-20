'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, DateField, FilterBar, FormField, PageHeader, StatusPill, type DataColumn } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { fetchLedger, invKeys, type LedgerRow } from './inv-client';
import { groupDigits, trimZeros } from '../lib/screen-logic';
import { useInvName } from './use-inv';

const asDate = (text: string) => new Date(text.includes('T') || text.endsWith('Z') ? text : text.replace(' ', 'T') + 'Z');

export function LedgerScreen({ itemId }: { itemId: string }) {
  const t = useTranslations('inv.ledger');
  const tk = useTranslations('inventory.kinds');
  const tt = useTranslations('inventory.types');
  const name = useInvName();
  const format = useFormatter();
  const canReceive = useCan('inventory.receive');
  const canDispatch = useCan('inventory.dispatch');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const query = { from: from ? `${from}T00:00:00.000Z` : undefined, to: to ? `${to}T23:59:59.999Z` : undefined, page, pageSize };
  const list = useQuery({ queryKey: invKeys.ledger(itemId, query), queryFn: () => fetchLedger(itemId, query), placeholderData: keepPreviousData });
  const data = list.data;
  const unit = data?.item.baseUnit ?? '';
  const qty = (v: string) => groupDigits(trimZeros(v));

  const columns: DataColumn<LedgerRow>[] = [
    { id: 'number', header: t('columns.number'), mobile: 'title', hideable: false, accessor: (r) => r.number, cell: (r) => <Link href={`/inventory/movements/${r.id}`} className="font-mono text-sm font-semibold underline-offset-4 hover:underline">{r.number}</Link> },
    { id: 'at', header: t('columns.date'), accessor: (r) => r.occurredAt, cell: (r) => format.dateTime(asDate(r.occurredAt), { dateStyle: 'medium', timeStyle: 'short' }) },
    { id: 'kind', header: t('columns.kind'), accessor: (r) => r.kind, cell: (r) => tk(r.kind as never) },
    { id: 'lot', header: t('columns.lot'), accessor: (r) => r.lotNo ?? '', cell: (r) => <span className="font-mono text-sm">{r.lotNo ?? ''}</span> },
    { id: 'party', header: t('columns.party'), accessor: (r) => r.partyCode ?? '', cell: (r) => (r.partyNames ? `${r.partyCode} · ${name({ names: r.partyNames })}` : '') },
    { id: 'qty', header: t('columns.quantity'), align: 'end', accessor: (r) => r.signedQty, cell: (r) => <span className={`font-semibold tabular-nums ${r.direction === 1 ? 'text-success' : 'text-danger'}`}>{r.direction === 1 ? '+' : ''}{qty(r.signedQty)} {unit}</span> },
    { id: 'balance', header: t('columns.balance'), align: 'end', accessor: (r) => r.balance, cell: (r) => <span className="tabular-nums">{qty(r.balance)} {unit}</span> },
    { id: 'by', header: t('columns.by'), defaultHidden: true, accessor: (r) => r.createdByName ?? '', cell: (r) => r.createdByName ?? '' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={data ? `${data.item.code} · ${name(data.item)}` : t('title')}
        description={data ? t('summary', { type: tt(data.item.type as never), onHand: qty(data.onHand), unit }) : undefined}
        breadcrumbs={[{ label: t('crumb'), href: '/inventory/stock' }]}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {data ? <StatusPill tone="info">{t('onHand', { onHand: qty(data.onHand), unit })}</StatusPill> : null}
            {canReceive ? <Button variant="outline" asChild><Link href="/inventory/receive">{t('receive')}</Link></Button> : null}
            {canDispatch ? <Button variant="outline" asChild><Link href="/inventory/dispatch">{t('dispatch')}</Link></Button> : null}
          </div>
        )}
      />
      <FilterBar activeCount={(from ? 1 : 0) + (to ? 1 : 0)} onReset={() => { setFrom(''); setTo(''); setPage(1); }}>
        <FormField label={t('from')}><DateField value={from || null} onChange={(v) => { setFrom(v ?? ''); setPage(1); }} /></FormField>
        <FormField label={t('to')}><DateField value={to || null} onChange={(v) => { setTo(v ?? ''); setPage(1); }} /></FormField>
      </FilterBar>
      <DataTable
        manual
        label={t('tableLabel')}
        columns={columns}
        rows={data?.rows ?? []}
        getRowId={(r) => r.id}
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isLoading}
        error={list.isError ? t('loadError') : undefined}
        onRetry={() => void list.refetch()}
        layout="auto"
      />
    </div>
  );
}

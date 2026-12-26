'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { EmptyState, Pagination, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, type ComboboxOption } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { actionLabel } from '@/modules/audit/lib/action-name';
import { diffJson, formatValue, leafName } from '@/modules/audit/lib/diff';
import type { AuditPage } from '@/modules/audit/server/query';
import { useCan } from '@/modules/auth/client';
import { localizedName } from '@/modules/masterdata/lib/names';
import { VEHICLE_TYPES, type VehicleType } from '../lib/constants';
import type { TransactionSummary } from '../server/transactions';
import { useWeighbridgeError } from './registry-client';

export interface HistoryTarget { kind: 'vehicle' | 'driver'; id: string; title: string }

/** Visits of one vehicle or driver, and (with `audit.view`) who changed the registry entry. Mount only while open. */
export function RegistryHistorySheet({ target, parties = [], onClose }: { target: HistoryTarget; parties?: ComboboxOption[]; onClose: () => void }) {
  const t = useTranslations('vehicles.history');
  const canAudit = useCan('audit.view');
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent>
        <SheetHeader><SheetTitle className="break-words">{t('title', { name: target.title })}</SheetTitle></SheetHeader>
        <SheetBody>
          {canAudit ? (
            <Tabs defaultValue="visits">
              <TabsList aria-label={t('tabs')}>
                <TabsTrigger value="visits">{t('visits')}</TabsTrigger>
                <TabsTrigger value="changes">{t('changes')}</TabsTrigger>
              </TabsList>
              <TabsContent value="visits"><Visits target={target} /></TabsContent>
              <TabsContent value="changes"><Changes target={target} parties={parties} /></TabsContent>
            </Tabs>
          ) : <Visits target={target} />}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function Visits({ target }: { target: HistoryTarget }) {
  const t = useTranslations('vehicles.history');
  const wb = useTranslations('weighbridge');
  const locale = useLocale();
  const format = useFormatter();
  const errorText = useWeighbridgeError();
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['weighbridge', 'registry-visits', target.kind, target.id, page],
    queryFn: () => apiFetch<{ rows: TransactionSummary[]; total: number }>('/api/weighbridge/transactions', {
      query: { [target.kind === 'vehicle' ? 'vehicleId' : 'driverId']: target.id, page, pageSize: 25 },
    }),
  });

  if (list.isError) return <p role="alert" className="py-3 text-sm font-medium text-danger">{errorText(list.error)}</p>;
  if (!list.data) return <Skeleton className="mt-3 h-32 w-full" />;
  return (
    <div className="flex flex-col gap-3 pt-3">
      {target.kind === 'driver' ? <p className="text-sm text-muted-foreground">{t('driverHint')}</p> : null}
      {list.data.total === 0 ? <EmptyState as="h3" title={t('noVisits')} /> : (
        <>
          <p className="text-sm font-medium">{t('count', { count: list.data.total })}</p>
          <ul className="flex flex-col gap-2">
            {list.data.rows.map((r) => (
              <li key={r.id} className="break-words rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <Link href={`/weighbridge/transactions/${r.id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{r.reportNo}</Link>
                  {r.netKg ? <span className="font-semibold">{wb('list.netWeight', { weight: r.netKg })}</span> : null}
                </div>
                <p className="text-sm">{localizedName({ names: r.partyNames }, locale)}</p>
                <p className="text-sm text-muted-foreground">{wb(`type.${r.type}`)}, {wb(`status.${r.status}`)}</p>
                <p className="text-sm text-muted-foreground">{format.dateTime(new Date(r.openedAt), { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </li>
            ))}
          </ul>
          {list.data.total > 25 ? <Pagination page={page} pageSize={25} total={list.data.total} onPageChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}

function Changes({ target, parties }: { target: HistoryTarget; parties: ComboboxOption[] }) {
  const t = useTranslations('vehicles.history');
  const v = useTranslations('vehicles');
  const audit = useTranslations('audit');
  const states = useTranslations('common.states');
  const format = useFormatter();
  const errorText = useWeighbridgeError();
  const list = useQuery({
    queryKey: ['weighbridge', 'registry-changes', target.kind, target.id],
    queryFn: () => apiFetch<AuditPage>('/api/audit', { query: { entityType: target.kind, entityId: target.id, limit: 50 } }),
  });

  const labels: Record<string, string> = {
    plate: v('plate'), vehicleType: v('type'), defaultPartyId: v('defaultParty'), notes: v('notes'),
    name: v('drivers.name'), phone: v('drivers.phone'), isActive: v('drivers.active'), idNoteChanged: v('drivers.idNote'),
  };
  function show(field: string, value: unknown): string {
    if (value === null || value === undefined || value === '') return audit('sheet.empty');
    if (field === 'isActive') return value ? states('active') : states('inactive');
    if (field === 'idNoteChanged') return states('updated');
    if (field === 'vehicleType' && (VEHICLE_TYPES as readonly unknown[]).includes(value)) return v(`types.${value as VehicleType}`);
    if (field === 'defaultPartyId') return parties.find((p) => p.value === value)?.label ?? formatValue(value);
    return formatValue(value);
  }

  if (list.isError) return <p role="alert" className="py-3 text-sm font-medium text-danger">{errorText(list.error)}</p>;
  if (!list.data) return <Skeleton className="mt-3 h-32 w-full" />;
  if (list.data.rows.length === 0) return <EmptyState as="h3" title={t('noChanges')} />;
  return (
    <div className="flex flex-col gap-3 pt-3">
      <ul className="flex flex-col gap-2">
        {list.data.rows.map((row) => (
          <li key={row.id} className="break-words rounded-lg border border-border p-3">
            <p className="font-semibold">{actionLabel(audit, row.action)}</p>
            <p className="text-sm text-muted-foreground">{row.actorLabel}</p>
            <p className="text-sm text-muted-foreground">{format.dateTime(new Date(row.at), { dateStyle: 'medium', timeStyle: 'short' })}</p>
            <dl className="mt-2 flex flex-col gap-1 text-sm">
              {diffJson(row.before, row.after).map((d) => {
                const field = leafName(d.path);
                return (
                  <div key={d.path}>
                    <dt className="font-medium">{labels[field] ?? field}</dt>
                    <dd>
                      {d.kind !== 'added' ? <del className="me-2 text-muted-foreground"><span className="sr-only">{audit('sheet.before')}: </span>{show(field, d.before)}</del> : null}
                      <span><span className="sr-only">{audit('sheet.after')}: </span>{show(field, d.after)}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
      </ul>
      {list.data.nextCursor ? <p className="text-sm text-muted-foreground">{t('changesLimited')}</p> : null}
    </div>
  );
}

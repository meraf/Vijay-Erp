'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, ConfirmDialog, CopyButton, DataTable, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, Input, PageHeader, SearchInput, Select, StatusPill, toast, type DataColumn } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { deviceHealth, deviceInput, type DeviceHealth } from '../lib/devices';
import type { DeviceRow } from '../server/devices';
import { gatewayCall, readPairing, savePairing, type GatewayAdms } from './adms-gateway';
import { asDate, get } from './client';
import { useAttError, useTimes } from './shared';

interface List { items: DeviceRow[]; gatewayHost: string; admsPort: number }
interface Secret { serial: string; token: string }
type Row = DeviceRow & { health: DeviceHealth; heartbeat: string | null };

const TONES = { online: 'success', offline: 'danger', never: 'warning', missing: 'warning', inactive: 'neutral', unknown: 'neutral' } as const;
const HEALTH = Object.keys(TONES) as DeviceHealth[];

function useGatewayText() {
  const t = useTranslations('devices');
  const fallback = useAttError();
  return (e: unknown) => {
    const code = (e as { code?: string } | null)?.code ?? '';
    return t.has(`gatewayErrors.${code}` as never) ? t(`gatewayErrors.${code}` as never) : fallback(e);
  };
}

function DeviceDialog({ device, serial, onClose, onToken }: { device: Row | null; serial: string; onClose: () => void; onToken: (s: Secret) => void }) {
  const t = useTranslations('devices');
  const errorText = useAttError();
  const [d, setD] = useState({ serial: device?.serial ?? serial, name: device?.name ?? '', active: device?.active ?? true });
  const [bad, setBad] = useState(false);
  const save = useMutation({
    mutationFn: () => device
      ? apiFetch(`/api/attendance/devices/${device.id}`, { method: 'PATCH', body: { name: d.name, active: d.active }, mutationId: true })
      : apiFetch<Secret>('/api/attendance/devices', { method: 'POST', body: { serial: d.serial, name: d.name } }),
    onSuccess: (out) => { onClose(); if (device) toast({ tone: 'success', title: t('saved') }); else onToken(out as Secret); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const ok = deviceInput.safeParse(d).success;
    setBad(!ok);
    if (ok) save.mutate();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t(device ? 'edit' : 'register')}</DialogTitle></DialogHeader>
        <form onSubmit={submit} noValidate>
          <DialogBody className="flex flex-col gap-3">
            <FormField label={t('serial')} hint={t('serialHint')} required>
              <Input value={d.serial} maxLength={40} disabled={!!device} autoCapitalize="characters" onChange={(e) => setD({ ...d, serial: e.target.value })} />
            </FormField>
            <FormField label={t('name')} hint={t('nameHint')} required>
              <Input value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} />
            </FormField>
            {device ? <Checkbox label={t('activeLabel')} checked={d.active} onCheckedChange={(active) => setD({ ...d, active })} /> : null}
            {bad || save.error ? <p role="alert" className="text-sm text-danger">{bad ? t('invalid') : errorText(save.error)}</p> : null}
          </DialogBody>
          <DialogFooter><Button type="submit" loading={save.isPending}>{t('save')}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shows a new token once and hands it to the gateway when this computer is paired. */
function TokenDialog({ secret, pairing, onClose }: { secret: Secret; pairing: string; onClose: () => void }) {
  const t = useTranslations('devices');
  const errorText = useGatewayText();
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: () => gatewayCall(pairing, '/api/adms/devices', secret),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['adms'] }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('tokenTitle', { serial: secret.serial })}</DialogTitle></DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <p className="text-sm">{t('tokenOnce')}</p>
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-md bg-muted p-3 text-sm">{secret.token}</code><CopyButton value={secret.token} /></div>
          {!pairing ? <p className="text-sm text-muted-foreground">{t('pairFirst')}</p> : null}
          {send.isSuccess ? <p role="status" className="text-sm font-medium">{t('sent')}</p> : null}
          {send.error ? <p role="alert" className="text-sm text-danger">{errorText(send.error)}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('done')}</Button>
          <Button disabled={!pairing || send.isSuccess} loading={send.isPending} onClick={() => send.mutate()}>{t('send')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DevicesScreen() {
  const t = useTranslations('devices');
  const times = useTimes();
  const errorText = useAttError();
  const gatewayText = useGatewayText();
  const client = useQueryClient();
  const [pairing, setPairing] = useState(readPairing);
  const [draft, setDraft] = useState(pairing);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<{ device: Row | null; serial: string } | null>(null);
  const [rotating, setRotating] = useState<Row | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);

  const list = useQuery({ queryKey: ['attendance', 'devices'], queryFn: () => get<List>('/api/attendance/devices'), refetchInterval: 30_000 });
  const gateway = useQuery({ queryKey: ['adms', pairing], enabled: !!pairing, retry: false, refetchInterval: 10_000, queryFn: () => gatewayCall<GatewayAdms>(pairing, '/api/adms') });
  const live = gateway.isError ? undefined : gateway.data;
  const refresh = () => void client.invalidateQueries({ queryKey: ['attendance', 'devices'] });

  const rows: Row[] = (list.data?.items ?? []).map((d) => {
    const seen = live ? live.devices.find((g) => g.serial === d.serial) : null;
    return { ...d, health: deviceHealth(d.active, seen, Date.now()), heartbeat: seen?.lastSeenAt ?? null };
  });
  const term = search.trim().toLowerCase();
  const shown = rows.filter((r) => (filter === 'all' || r.health === filter) && `${r.name} ${r.serial}`.toLowerCase().includes(term));
  const when = (v: string | null) => (v ? times.dateTime(v) : t('never'));

  const columns: DataColumn<Row>[] = [
    { id: 'name', header: t('name'), accessor: (r) => r.name, sortable: true, mobile: 'title', cell: (r) => <span className="break-words font-medium">{r.name}</span> },
    { id: 'serial', header: t('serial'), accessor: (r) => r.serial, sortable: true, cell: (r) => <span className="break-all">{r.serial}</span> },
    { id: 'health', header: t('health'), accessor: (r) => r.health, sortable: true, cell: (r) => <StatusPill tone={TONES[r.health]}>{t(`states.${r.health}`)}</StatusPill> },
    { id: 'heartbeat', header: t('heartbeat'), accessor: (r) => r.heartbeat ?? '', sortable: true, cell: (r) => when(r.heartbeat) },
    { id: 'delivered', header: t('delivered'), accessor: (r) => (r.lastSeenAt ? asDate(r.lastSeenAt).toISOString() : ''), sortable: true, cell: (r) => when(r.lastSeenAt) },
    { id: 'punches', header: t('punches'), accessor: (r) => r.punches, sortable: true, align: 'end', cell: (r) => r.punches },
  ];

  const address: [string, string][] = [[t('serverAddress'), list.data?.gatewayHost ?? ''], [t('serverPort'), String(list.data?.admsPort ?? '')]];
  const pair = (e: FormEvent) => { e.preventDefault(); const v = draft.trim(); savePairing(v); setPairing(v); };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={<Button onClick={() => setEditing({ device: null, serial: '' })}>{t('register')}</Button>} />
      <p className="rounded-md border border-border bg-muted p-3 text-sm"><strong>{t('privacyTitle')}</strong> {t('privacy')}</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
          <h2 className="font-semibold">{t('terminalSetup')}</h2>
          <p className="text-sm text-muted-foreground">{t('terminalSetupHint')}</p>
          <dl className="flex flex-col gap-1">
            {address.map(([label, value]) => (
              <div key={label} className="flex min-h-11 items-center justify-between gap-2">
                <dt className="text-sm">{label}</dt>
                <dd className="flex items-center gap-2 break-all text-lg font-semibold">{value || t('notSet')}{value ? <CopyButton value={value} /> : null}</dd>
              </div>
            ))}
          </dl>
          {list.data && !list.data.gatewayHost ? <Link href="/settings" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{t('openSettings')}</Link> : null}
        </section>

        <section className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
          <h2 className="font-semibold">{t('gateway')}</h2>
          <form onSubmit={pair} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1"><FormField label={t('pairingToken')} hint={t('pairingHint')}><Input type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} /></FormField></div>
            <Button type="submit" variant="outline">{t('pair')}</Button>
          </form>
          <div role="status" className="text-sm">
            {!pairing ? <p>{t('notPaired')}</p>
              : gateway.isError ? <p className="text-danger">{gatewayText(gateway.error)}</p>
              : live ? <p>{t('queue', { batches: live.queued, punches: live.punches })}{live.lastError ? <span className="block text-danger">{t('forwardError', { code: live.lastError })}</span> : null}</p>
              : <p>{t('connecting')}</p>}
          </div>
          {live?.unknown.filter((u) => !rows.some((r) => r.serial === u.serial)).map((u) => (
            <div key={u.serial} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-sm">
              <span className="break-all">{t('unknownTerminal', { serial: u.serial })}</span>
              <Button size="sm" variant="secondary" onClick={() => setEditing({ device: null, serial: u.serial })}>{t('register')}</Button>
            </div>
          ))}
        </section>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex-1"><SearchInput value={search} onValueChange={setSearch} /></div>
        <Select value={filter} onValueChange={setFilter} aria-label={t('health')} options={[{ value: 'all', label: t('allStates') }, ...HEALTH.map((h) => ({ value: h, label: t(`states.${h}`) }))]} />
      </div>
      <DataTable
        label={t('title')} columns={columns} rows={shown} getRowId={(r) => r.id} loading={list.isPending}
        error={list.error ? errorText(list.error) : undefined} onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={t('empty')} description={t('emptyHint')} />}
        rowActions={(r) => (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing({ device: r, serial: r.serial })}>{t('edit')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setRotating(r)}>{t('newToken')}</Button>
          </div>
        )}
      />
      <p className="text-sm text-muted-foreground">{t('csvFallback')} <Link href="/attendance/unmatched" className="inline-flex min-h-11 items-center underline underline-offset-4">{t('openImport')}</Link></p>

      {editing ? <DeviceDialog {...editing} onClose={() => { setEditing(null); refresh(); }} onToken={setSecret} /> : null}
      {secret ? <TokenDialog secret={secret} pairing={pairing} onClose={() => setSecret(null)} /> : null}
      <ConfirmDialog
        open={!!rotating} onOpenChange={(o) => !o && setRotating(null)} title={t('newToken')} description={t('newTokenWarning')} confirmLabel={t('newToken')} tone="danger"
        onConfirm={async () => {
          try { setSecret(await apiFetch<Secret>(`/api/attendance/devices/${rotating!.id}/token`, { method: 'POST' })); }
          catch (e) { toast({ tone: 'danger', title: errorText(e) }); }
        }}
      />
    </div>
  );
}

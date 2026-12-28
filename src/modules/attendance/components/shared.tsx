'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { screenLocale } from '@/lib/format';
import { useCallback, useMemo } from 'react';
import { Combobox, Select, toast, type ComboboxOption } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { OfflineError } from '@/modules/offline/client';
import type { Method } from '@/modules/offline/client/types';
import { useOfflineMutation, type SavedResult } from '@/modules/offline/client/hooks';
import { localParts } from '@/modules/batches/lib/shifts';
import { asDate, get, type EmployeeOption, type Named, type Reason, type ShiftRow } from './client';

const HOUR = 3_600_000;
/** Reference lists stay in memory so entry forms keep working if the connection drops. */
const kept = { staleTime: 60_000, gcTime: Infinity, networkMode: 'offlineFirst' as const };

export function useAttError() {
  const t = useTranslations();
  const shared = useApiErrorText();
  return useCallback((error: unknown): string => {
    if (error instanceof ApiError || error instanceof OfflineError) {
      for (const key of [`attendance.errors.${error.code}`, `offline.errors.${error.code}`]) {
        if (t.has(key as never)) return t(key as never, error.params as never);
      }
      return shared(new ApiError(error.code, error.params as Record<string, unknown>)).message;
    }
    return shared(error).message;
  }, [t, shared]);
}

export function useName() {
  const locale = useLocale();
  return useCallback((row: { names: Names | null } | undefined | null) => (row?.names ? localizedName({ names: row.names }, locale) : ''), [locale]);
}

export function useTimes() {
  const locale = useLocale();
  const zone = useTimeZone() ?? 'Africa/Addis_Ababa';
  return useMemo(() => {
    const dt = new Intl.DateTimeFormat(screenLocale(locale), { timeZone: zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', numberingSystem: 'latn' });
    return {
      zone,
      today: localParts(new Date(), zone).date,
      dateTime: (v: string | null) => (v ? dt.format(asDate(v)) : '–'),
      /** `HH:MM` on the plant clock, or an empty string. */
      clock: (v: string | null) => {
        if (!v) return '';
        const { minute } = localParts(asDate(v), zone);
        return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
      },
    };
  }, [locale, zone]);
}

/** Every entry form saves through the device queue: sent now, or kept and replayed once when back online. */
export function useSave<V>(options: {
  request: (v: V) => { route: string; method?: Method; body: unknown; orderKey?: string };
  label: string;
  onDone?: (result: SavedResult, v: V) => void;
  quiet?: boolean;
}) {
  const t = useTranslations('attendance.ui');
  const text = useAttError();
  const client = useQueryClient();
  const mutation = useOfflineMutation<V>({
    request: (v) => {
      const r = options.request(v);
      return { route: r.route, method: r.method ?? 'POST', body: r.body, orderKey: r.orderKey, label: options.label, entity: { type: 'attendance' } };
    },
    onSaved: (result, v) => {
      if (!options.quiet) toast({ tone: result.status === 'sent' ? 'success' : 'info', title: t(result.status === 'sent' ? 'savedServer' : 'savedDevice') });
      if (result.status === 'sent') void client.invalidateQueries({ queryKey: ['attendance'] });
      options.onDone?.(result, v);
    },
  });
  return { ...mutation, errorText: mutation.error ? text(mutation.error) : null, submit: (v: V) => mutation.mutate(v, { onError: (e) => toast({ tone: 'danger', title: text(e) }) }) };
}

export const useDepartments = () => useQuery({ queryKey: ['attendance', 'departments'], queryFn: () => get<Named[]>('/api/employees/departments'), ...kept });
export const useDesignations = () => useQuery({ queryKey: ['attendance', 'designations'], queryFn: () => get<Named[]>('/api/employees/designations'), ...kept });
export const useShifts = () => useQuery({ queryKey: ['attendance', 'shifts'], queryFn: () => get<ShiftRow[]>('/api/attendance/shifts'), ...kept });
export const useReasons = () => useQuery({ queryKey: ['attendance', 'reasons'], queryFn: () => get<Reason[]>('/api/attendance/reasons', { active: true }), ...kept });
export const useStaff = () => useQuery({ queryKey: ['attendance', 'staff'], queryFn: () => get<EmployeeOption[]>('/api/attendance/lookup', { limit: 500 }), ...kept });

export function EmployeePicker({ value, onChange, exclude, label }: { value: string | null; onChange: (id: string | null) => void; exclude?: ReadonlySet<string>; label?: string }) {
  const t = useTranslations('attendance.ui');
  const name = useName();
  const staff = useStaff();
  const options: ComboboxOption[] = (staff.data ?? []).filter((e) => !exclude?.has(e.id)).map((e) => ({ value: e.id, label: `${e.code} ${name(e)}` }));
  return <Combobox value={value} onValueChange={(v) => onChange(v)} options={options} placeholder={t('pickEmployee')} aria-label={label ?? t('employee')} clearable />;
}

const NONE = '_';
/** A Radix select that can also hold "nothing chosen" (all departments, no supervisor ...). */
export function OptionalSelect({ value, onChange, options, empty, label, disabled }: {
  value: string; onChange: (v: string) => void; options: readonly { value: string; label: string }[]; empty: string; label: string; disabled?: boolean;
}) {
  return <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)} aria-label={label} disabled={disabled} options={[{ value: NONE, label: empty }, ...options]} />;
}

export function DepartmentSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('attendance.ui');
  const name = useName();
  const list = useDepartments();
  return <OptionalSelect value={value} onChange={onChange} label={t('department')} empty={t('allDepartments')} options={(list.data ?? []).map((d) => ({ value: d.id, label: name(d) }))} />;
}

/** The first-in to last-out span on a 24 hour track, with night hours shaded. */
export function DayBar({ firstIn, lastOut }: { firstIn: string | null; lastOut: string | null }) {
  const { clock } = useTimes();
  const pct = (v: string) => { const [h, m] = clock(v).split(':').map(Number); return (((h! * 60 + m!) * 60_000) / (24 * HOUR)) * 100; };
  const from = firstIn ? pct(firstIn) : null;
  const to = lastOut ? pct(lastOut) : null;
  return (
    <span aria-hidden="true" className="relative block h-2.5 w-full min-w-24 overflow-hidden rounded-sm bg-muted">
      <span className="absolute inset-y-0 left-0 w-1/4 bg-foreground/10" />
      <span className="absolute inset-y-0 right-0 w-[8.33%] bg-foreground/10" />
      {from !== null && to !== null ? <span className="absolute inset-y-0 bg-primary" style={{ left: `${from}%`, width: `${Math.max(1, (to > from ? to : 100) - from)}%` }} /> : null}
      {from !== null && to === null ? <span className="absolute inset-y-0 w-1.5 bg-warning" style={{ left: `${from}%` }} /> : null}
    </span>
  );
}

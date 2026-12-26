'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { Combobox } from '@/components/ui';
import { localizedName } from '@/modules/masterdata/lib/names';
import { fetchLookup } from './report-client';

/** A filter whose value is a record ID, chosen by name. */
export function LookupFilter({ lookup, value, onChange, label }: { lookup: string; value: string; onChange: (id: string) => void; label: string }) {
  const locale = useLocale();
  const found = useQuery({ queryKey: ['reports', 'lookup', lookup], queryFn: () => fetchLookup(lookup) });
  const options = (found.data ?? []).map((row) => {
    const name = row.name ?? localizedName({ names: row.names ?? {} }, locale as never);
    return { value: row.id, label: row.code ? `${row.code} · ${name}` : name };
  });
  return <Combobox value={value || null} options={options} onValueChange={(v) => onChange(v ?? '')} placeholder={label} aria-label={label} />;
}

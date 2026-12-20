'use client';

import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Combobox, type ComboboxOption } from '@/components/ui';
import type { ItemRecord, PartyRecord, PartySlim } from '@/modules/masterdata/lib/types';
import { useRefData } from '@/modules/offline/client';
import { useInvName } from './use-inv';

export type PickerItem = Omit<ItemRecord, 'notes' | 'createdAt' | 'updatedAt'>;
type PickerParty = PartySlim | Omit<PartyRecord, 'notes' | 'createdAt' | 'updatedAt'>;

/** Active items from the device's copy of the master data, so the forms keep working without a connection. */
export function useItems(types?: readonly string[]) {
  const ref = useRefData('items');
  const items = useMemo(() => ((ref.data ?? []) as PickerItem[]).filter((i) => i.isActive && (!types || types.includes(i.type))), [ref.data, types]);
  return { items, loading: ref.isLoading, error: ref.error };
}
export function useParties(kind: 'supplier' | 'customer') {
  const ref = useRefData('parties');
  const parties = useMemo(() => ((ref.data ?? []) as PickerParty[]).filter((p) => p.isActive && (p.type === kind || p.type === 'both')), [ref.data, kind]);
  return { parties, loading: ref.isLoading };
}

export function ItemPicker({ id, value, onChange, items, invalid, disabled }: { id?: string; value: string; onChange: (item: PickerItem | null) => void; items: PickerItem[]; invalid?: boolean; disabled?: boolean }) {
  const t = useTranslations('inv.picker');
  const name = useInvName();
  const options: ComboboxOption[] = useMemo(() => items.map((i) => ({ value: i.id, label: `${i.code} · ${name(i)}` })), [items, name]);
  return (
    <Combobox
      id={id} value={value || null} options={options} invalid={invalid} disabled={disabled} clearable={false}
      placeholder={t('item')}
      onValueChange={(v) => onChange(items.find((i) => i.id === v) ?? null)}
    />
  );
}

export function PartyPicker({ id, value, onChange, parties, placeholder, disabled }: { id?: string; value: string; onChange: (id: string) => void; parties: PickerParty[]; placeholder: string; disabled?: boolean }) {
  const name = useInvName();
  const options: ComboboxOption[] = useMemo(() => parties.map((p) => ({ value: p.id, label: `${p.code} · ${name(p)}` })), [parties, name]);
  return <Combobox id={id} value={value || null} options={options} disabled={disabled} placeholder={placeholder} onValueChange={(v) => onChange(v ?? '')} />;
}

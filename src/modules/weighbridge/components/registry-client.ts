'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { toast, type ComboboxOption } from '@/components/ui';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { useRefData } from '@/modules/offline/client';
import type { SavedResult } from '@/modules/offline/client/hooks';

/** Translates a weighbridge error code from the API or the offline queue. */
export function useWeighbridgeError() {
  const t = useTranslations('weighbridge');
  return (error: unknown): string => {
    const { code, params } = (error ?? {}) as { code?: string; params?: Record<string, string> };
    return code && t.has(`errors.${code}` as never) ? t(`errors.${code}` as never, params as never) : t('console.failed');
  };
}

/** After a registry save: refresh the lists and say whether it reached the server or is waiting on this device. */
export function useRegistrySaved() {
  const client = useQueryClient();
  const offline = useTranslations('offline.saveState');
  return (result: SavedResult, title: string) => {
    void client.invalidateQueries({ queryKey: ['weighbridge'] });
    toast({ title, description: result.status === 'queued' ? offline('device') : undefined, tone: 'success' });
  };
}

/** Active suppliers and customers from the device's copy of the master data. */
export function usePartyOptions(): ComboboxOption[] {
  const ref = useRefData('parties');
  const locale = useLocale();
  return useMemo(() => ((ref.data ?? []) as { id: string; code: string; names: Names; isActive: boolean }[])
    .filter((p) => p.isActive)
    .map((p) => ({ value: p.id, label: `${p.code} · ${localizedName(p, locale) || p.code}` })), [ref.data, locale]);
}

'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from '@/components/ui';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { useApiErrorText } from '../use-api-error';

/** Name of a role in the current language (the four-language `names` of the role row). */
export function useRoleLabel() {
  const locale = useLocale();
  return (role: { key: string; names: Names }) => localizedName({ names: role.names }, locale) || role.key;
}

/** Label of a permission (`users.view`) and of its group from the `permissions` messages; the key itself if untranslated. */
export function usePermissionLabels() {
  const t = useTranslations('permissions');
  return {
    permission: (key: string) => (t.has(key as never) ? t(key as never) : key),
    group: (group: string) => (t.has(`groups.${group}` as never) ? t(`groups.${group}` as never) : group),
  };
}

/**
 * Runs a write, then refreshes the listed query prefixes; a failure becomes a translated error toast.
 * Returns the result, or `undefined` when it failed (the caller decides what to do next).
 */
export function useAction(invalidate: readonly (readonly unknown[])[]) {
  const client = useQueryClient();
  const errorText = useApiErrorText();
  return async function run<T>(work: () => Promise<T>, success?: string): Promise<T | undefined> {
    try {
      const result = await work();
      await Promise.all(invalidate.map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })));
      if (success) toast({ tone: 'success', title: success });
      return result;
    } catch (error) {
      const text = errorText(error);
      toast({ tone: 'danger', title: text.message, description: text.detail });
      return undefined;
    }
  };
}

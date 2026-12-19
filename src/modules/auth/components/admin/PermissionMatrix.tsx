'use client';

import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, EmptyState, SearchInput, Skeleton } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { groupPermissions } from '../../lib/admin-rules';
import type { RoleDetail } from '../../lib/admin-types';
import { changeCount, filterGroups, groupState, toggleGroup, toggleKey } from '../../lib/matrix-logic';
import { adminKeys, fetchPermissions, saveRolePermissions } from './admin-client';
import { useAction, usePermissionLabels, useRoleLabel } from './use-admin';

/**
 * The permission matrix of one role: groups by module, search, "select all in group". `admin` is implicit (all ticked,
 * locked); without `roles.manage` the matrix is read-only. Saving replaces the role's whole grant set.
 */
export function PermissionMatrix({ role }: { role: RoleDetail }) {
  const t = useTranslations('roles.matrix');
  const c = useTranslations('common.actions');
  const label = useRoleLabel();
  const names = usePermissionLabels();
  const canManage = useCan('roles.manage');
  const run = useAction([adminKeys.roles, adminKeys.role(role.key)]);
  const catalogue = useQuery({ queryKey: adminKeys.permissions, queryFn: fetchPermissions });
  const saved = useMemo(() => new Set(role.permissions), [role.permissions]);
  const [selected, setSelected] = useState<Set<string>>(saved);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = role.implicit || !canManage;

  useEffect(() => setSelected(new Set(role.permissions)), [role.key, role.permissions]);

  const groups = useMemo(() => groupPermissions(catalogue.data ?? []), [catalogue.data]);
  const visible = useMemo(() => filterGroups(groups, query, names.permission, names.group), [groups, query, names]);
  const dirty = changeCount(saved, selected);

  async function save() {
    setSaving(true);
    await run(() => saveRolePermissions(role.key, [...selected]), t('saved'));
    setSaving(false);
  }

  return (
    <section aria-labelledby="matrix-title" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="matrix-title" className="text-xl font-bold">{t('title', { role: label(role) })}</h2>
        <p className="text-sm text-muted-foreground">{t('summary', { selected: selected.size, total: catalogue.data?.length ?? 0 })}</p>
        {role.implicit ? (
          <p role="note" className="flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm"><Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('adminFixed')}</p>
        ) : !canManage ? (
          <p role="note" className="flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm"><Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('readOnly')}</p>
        ) : null}
      </div>
      <SearchInput value={query} onValueChange={setQuery} placeholder={t('searchPlaceholder')} label={t('search')} />
      {catalogue.isLoading ? (
        <div className="flex flex-col gap-3" aria-busy="true"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : catalogue.isError ? (
        <EmptyState title={t('loadError')} action={<Button variant="outline" onClick={() => void catalogue.refetch()}>{c('retry')}</Button>} />
      ) : visible.length === 0 ? (
        <EmptyState title={t('noMatch')} description={t('noMatchHint')} />
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map(({ group, keys }) => {
            const all = groups.find((g) => g.group === group)?.keys ?? keys;
            const state = groupState(all, selected);
            return (
              <fieldset key={group} className="rounded-lg border border-border bg-card">
                <legend className="sr-only">{names.group(group)}</legend>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-3 py-1">
                  <h3 className="text-base font-bold">{names.group(group)}</h3>
                  <Checkbox
                    label={t('selectGroup')}
                    checked={role.implicit ? true : state === 'all' ? true : state === 'some' ? 'indeterminate' : false}
                    disabled={locked}
                    onCheckedChange={(on) => setSelected((s) => toggleGroup(s, all, on))}
                    className="w-auto"
                  />
                </div>
                <ul className="grid gap-x-4 px-3 sm:grid-cols-2">
                  {keys.map((key) => (
                    <li key={key} className="min-w-0">
                      <Checkbox
                        label={names.permission(key)}
                        description={<code className="break-all text-xs">{key}</code>}
                        checked={role.implicit || selected.has(key)}
                        disabled={locked}
                        onCheckedChange={(on) => setSelected((s) => toggleKey(s, key, on))}
                      />
                    </li>
                  ))}
                </ul>
              </fieldset>
            );
          })}
        </div>
      )}
      {!locked ? (
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/95 px-1 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <p aria-live="polite" className="text-sm font-medium">{dirty === 0 ? t('noChanges') : t('changes', { count: dirty })}</p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={dirty === 0 || saving} onClick={() => setSelected(new Set(saved))}>{c('reset')}</Button>
            <Button disabled={dirty === 0} loading={saving} onClick={save}>{c('saveChanges')}</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

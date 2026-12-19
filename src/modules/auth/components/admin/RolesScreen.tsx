'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Plus, Shield, Trash2, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, Button, EmptyState, IconButton, PageHeader, Skeleton, useConfirm } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useCan } from '@/modules/auth/client';
import type { RoleRow } from '../../lib/admin-types';
import { adminKeys, createRole, deleteRole, fetchRole, fetchRoles, updateRole } from './admin-client';
import { PermissionMatrix } from './PermissionMatrix';
import { RoleFormDialog } from './RoleFormDialog';
import { useAction, useRoleLabel } from './use-admin';

/** Master-detail: the roles on one side, the permission matrix of the chosen role on the other (stacked on phones). */
export function RolesScreen() {
  const t = useTranslations('roles');
  const confirm = useConfirm();
  const label = useRoleLabel();
  const canManage = useCan('roles.manage');
  const run = useAction([adminKeys.roles, adminKeys.usersAll]);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<RoleRow | 'new' | null>(null);

  const list = useQuery({ queryKey: adminKeys.roles, queryFn: fetchRoles });
  const detail = useQuery({ queryKey: adminKeys.role(selected ?? ''), queryFn: () => fetchRole(selected!), enabled: selected !== null });

  const describe = (r: RoleRow) => (r.isSystem && t.has(`${r.key}.description` as never) ? t(`${r.key}.description` as never) : r.description);

  async function submit(values: { key: string; names: Record<string, string>; description: string }): Promise<boolean> {
    if (form === 'new') {
      const created = await run(() => createRole({ ...values, permissions: [] }), t('toast.created'));
      if (created) setSelected(created.key);
      return created !== undefined;
    }
    if (!form) return false;
    const key = form.key;
    return (await run(() => updateRole(key, { names: values.names, description: values.description }), t('toast.updated'))) !== undefined;
  }

  async function remove(role: RoleRow) {
    const ok = await confirm({ title: t('confirm.deleteTitle'), description: t('confirm.deleteBody', { name: label(role) }), tone: 'danger', confirmLabel: t('actions.delete') });
    if (!ok) return;
    if ((await run(() => deleteRole(role.key), t('toast.deleted'))) !== undefined && selected === role.key) setSelected(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={canManage ? <Button onClick={() => setForm('new')}><Plus aria-hidden="true" className="size-5" />{t('page.add')}</Button> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className={cn('flex flex-col gap-2', selected && 'hidden lg:flex')}>
          {list.isLoading ? (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)
          ) : list.isError ? (
            <EmptyState title={t('page.loadError')} action={<Button variant="outline" onClick={() => void list.refetch()}>{t('page.retry')}</Button>} />
          ) : (
            <ul className="flex flex-col gap-2" aria-label={t('page.listLabel')}>
              {list.data?.map((role) => (
                <li key={role.key}>
                  <div className={cn('flex items-stretch gap-1 rounded-lg border bg-card', selected === role.key ? 'border-primary ring-2 ring-primary/30' : 'border-border')}>
                    <button type="button" onClick={() => setSelected(role.key)} aria-current={selected === role.key} className="flex min-h-touch min-w-0 flex-1 flex-col gap-1 rounded-lg p-3 text-start hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="flex flex-wrap items-center gap-2">
                        <Shield aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                        <span className="break-words text-base font-bold">{label(role)}</span>
                        <Badge size="sm" tone={role.isSystem ? 'neutral' : 'accent'}>{role.isSystem ? t('page.system') : t('page.custom')}</Badge>
                      </span>
                      {describe(role) ? <span className="break-words text-sm text-muted-foreground">{describe(role)}</span> : null}
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><Users aria-hidden="true" className="size-4" />{t('page.users', { count: role.userCount })}</span>
                        <span>{t('page.permissions', { count: role.permissionCount })}</span>
                      </span>
                    </button>
                    {canManage && !role.isSystem ? (
                      <div className="flex flex-col justify-center pe-1">
                        <IconButton size="sm" label={t('actions.edit')} icon={<Pencil className="size-5" />} onClick={() => setForm(role)} />
                        <IconButton size="sm" label={t('actions.delete')} icon={<Trash2 className="size-5" />} onClick={() => remove(role)} />
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={cn('min-w-0', !selected && 'hidden lg:block')}>
          {selected === null ? (
            <EmptyState icon={<Shield />} title={t('page.pickTitle')} description={t('page.pickBody')} />
          ) : (
            <div className="flex flex-col gap-3">
              <Button variant="ghost" className="self-start lg:hidden" onClick={() => setSelected(null)}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('page.back')}</Button>
              {detail.isLoading ? (
                <Skeleton className="h-64" />
              ) : detail.isError || !detail.data ? (
                <EmptyState title={t('page.loadError')} action={<Button variant="outline" onClick={() => void detail.refetch()}>{t('page.retry')}</Button>} />
              ) : (
                <PermissionMatrix role={detail.data} />
              )}
            </div>
          )}
        </div>
      </div>
      <RoleFormDialog open={form !== null} onOpenChange={(open) => (open ? undefined : setForm(null))} role={form === 'new' ? null : form} onSubmit={submit} />
    </div>
  );
}

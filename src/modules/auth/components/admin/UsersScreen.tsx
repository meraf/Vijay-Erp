'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { KeyRound, LogOut, Pencil, Plus, Power, PowerOff } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, Button, DataTable, FilterBar, IconButton, PageHeader, SearchInput, Select, StatusPill, useConfirm, type DataColumn, type SortState } from '@/components/ui';
import { useCan, useSessionUser } from '@/modules/auth/client';
import type { RoleRow, UserFilters, UserRow } from '../../lib/admin-types';
import { adminKeys, createUser, fetchRoles, fetchUsers, forceUserLogout, resetUserPassword, setUserActive, setUserRoles, updateUser } from './admin-client';
import { TemporaryPasswordDialog, type Secret } from './TemporaryPasswordDialog';
import { UserSheet, type UserFormValues } from './UserSheet';
import { useAction, useRoleLabel } from './use-admin';

const initial: UserFilters = { q: '', role: 'all', status: 'all', sort: 'fullName', dir: 'asc', page: 1, pageSize: 20 };
const SORTABLE = new Set(['fullName', 'lastLoginAt']);

export function UsersScreen() {
  const t = useTranslations('users');
  const format = useFormatter();
  const confirm = useConfirm();
  const label = useRoleLabel();
  const me = useSessionUser();
  const canManage = useCan('users.manage');
  const canReset = useCan('users.reset_password');
  const canLogout = useCan('auth.sessions');
  const run = useAction([adminKeys.usersAll, adminKeys.roles]);

  const [filters, setFilters] = useState<UserFilters>(initial);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);

  const rolesQuery = useQuery({ queryKey: adminKeys.roles, queryFn: fetchRoles });
  const users = useQuery({ queryKey: adminKeys.users(filters), queryFn: () => fetchUsers(filters), placeholderData: keepPreviousData });
  const roles: RoleRow[] = rolesQuery.data ?? [];
  const patch = (next: Partial<UserFilters>) => setFilters((f) => ({ ...f, page: 1, ...next }));
  const activeFilters = (filters.role !== 'all' ? 1 : 0) + (filters.status !== 'all' ? 1 : 0);
  const sort: SortState = { id: filters.sort, dir: filters.dir };

  async function save(values: UserFormValues): Promise<boolean> {
    if (editing === 'new') {
      const created = await run(() => createUser({ username: values.username, fullName: values.fullName, email: values.email, locale: values.locale, roles: values.roles }), t('toast.created'));
      if (created) setSecret({ kind: 'created', username: created.user.username, fullName: created.user.fullName, password: created.temporaryPassword });
      return created !== undefined;
    }
    if (!editing) return false;
    const before = editing;
    if (values.fullName !== before.fullName || (values.email || null) !== before.email || values.locale !== before.locale) {
      if (!(await run(() => updateUser(before.id, { fullName: values.fullName, email: values.email, locale: values.locale })))) return false;
    }
    const same = values.roles.length === before.roles.length && values.roles.every((r) => before.roles.includes(r));
    if (!same && !(await run(() => setUserRoles(before.id, values.roles)))) return false;
    await run(async () => true, t('toast.updated'));
    return true;
  }

  async function toggleActive(user: UserRow) {
    const turnOn = !user.isActive;
    const ok = await confirm({
      title: turnOn ? t('confirm.activateTitle') : t('confirm.deactivateTitle'),
      description: turnOn ? t('confirm.activateBody', { name: user.fullName }) : t('confirm.deactivateBody', { name: user.fullName }),
      tone: turnOn ? 'default' : 'danger',
      confirmLabel: turnOn ? t('actions.activate') : t('actions.deactivate'),
    });
    if (ok) await run(() => setUserActive(user.id, turnOn), turnOn ? t('toast.activated') : t('toast.deactivated'));
  }

  async function reset(user: UserRow) {
    const ok = await confirm({ title: t('confirm.resetTitle'), description: t('confirm.resetBody', { name: user.fullName }), tone: 'danger', confirmLabel: t('actions.resetPassword') });
    if (!ok) return;
    const result = await run(() => resetUserPassword(user.id));
    if (result) setSecret({ kind: 'reset', username: user.username, fullName: user.fullName, password: result.temporaryPassword });
  }

  async function logout(user: UserRow) {
    const ok = await confirm({ title: t('confirm.logoutTitle'), description: t('confirm.logoutBody', { name: user.fullName }), confirmLabel: t('actions.forceLogout') });
    if (!ok) return;
    const result = await run(() => forceUserLogout(user.id));
    if (result) await run(async () => true, t('toast.loggedOut', { count: result.ended }));
  }

  const when = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' }) : t('lastLogin.never'));
  const columns: DataColumn<UserRow>[] = [
    {
      id: 'fullName', header: t('columns.name'), sortable: true, hideable: false, mobile: 'title', accessor: (u) => u.fullName,
      cell: (u) => (
        <div className="min-w-0">
          <div className="break-words font-semibold">{u.fullName}</div>
          <div className="break-all text-sm text-muted-foreground">{u.username}{u.email ? ` · ${u.email}` : ''}</div>
        </div>
      ),
    },
    {
      id: 'roles', header: t('columns.roles'), accessor: (u) => u.roles.join(','),
      cell: (u) => {
        if (u.roles.length === 0) return <span className="text-muted-foreground">{t('noRoles')}</span>;
        return (
          <ul className="flex flex-wrap gap-1">
            {u.roles.map((key) => {
              const role = roles.find((r) => r.key === key);
              return <li key={key}><Badge tone={key === 'admin' ? 'accent' : 'neutral'}>{role ? label(role) : key}</Badge></li>;
            })}
          </ul>
        );
      },
    },
    {
      id: 'status', header: t('columns.status'),
      cell: (u) => (!u.isActive ? <StatusPill tone="neutral">{t('status.inactive')}</StatusPill> : u.locked ? <StatusPill tone="danger">{t('status.locked')}</StatusPill> : u.mustChangePassword ? <StatusPill tone="warning">{t('status.mustChange')}</StatusPill> : <StatusPill tone="success">{t('status.active')}</StatusPill>),
    },
    { id: 'lastLoginAt', header: t('columns.lastLogin'), sortable: true, cell: (u) => <span className="text-sm">{when(u.lastLoginAt)}</span> },
  ];

  const rowActions = (u: UserRow) => (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {canManage ? <IconButton label={t('actions.edit')} icon={<Pencil className="size-5" />} onClick={() => setEditing(u)} /> : null}
      {canReset ? <IconButton label={t('actions.resetPassword')} icon={<KeyRound className="size-5" />} onClick={() => reset(u)} /> : null}
      {canLogout && u.id !== me?.id ? <IconButton label={t('actions.forceLogout')} icon={<LogOut className="size-5" />} onClick={() => logout(u)} /> : null}
      {canManage && u.id !== me?.id ? (
        <IconButton label={u.isActive ? t('actions.deactivate') : t('actions.activate')} icon={u.isActive ? <PowerOff className="size-5" /> : <Power className="size-5" />} onClick={() => toggleActive(u)} />
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={canManage ? <Button size="md" onClick={() => setEditing('new')}><Plus aria-hidden="true" className="size-5" />{t('page.add')}</Button> : undefined}
      />
      <FilterBar
        search={<SearchInput value={filters.q} onValueChange={(q) => patch({ q })} placeholder={t('page.searchPlaceholder')} label={t('page.search')} />}
        activeCount={activeFilters}
        onReset={() => setFilters({ ...initial, q: filters.q })}
      >
        <Select
          value={filters.role}
          onValueChange={(role) => patch({ role })}
          aria-label={t('filters.role')}
          options={[{ value: 'all', label: t('filters.allRoles') }, ...roles.map((r) => ({ value: r.key, label: label(r) }))]}
        />
        <Select
          value={filters.status}
          onValueChange={(status) => patch({ status: status as UserFilters['status'] })}
          aria-label={t('filters.status')}
          options={[
            { value: 'all', label: t('filters.allStatuses') }, { value: 'active', label: t('status.active') },
            { value: 'inactive', label: t('status.inactive') }, { value: 'locked', label: t('status.locked') },
          ]}
        />
      </FilterBar>
      <DataTable
        label={t('page.tableLabel')}
        columns={columns}
        rows={users.data?.rows ?? []}
        getRowId={(u) => u.id}
        manual
        sort={sort}
        onSortChange={(next) => setFilters((f) => ({ ...f, page: 1, sort: next && SORTABLE.has(next.id) ? (next.id as UserFilters['sort']) : 'fullName', dir: next?.dir ?? 'asc' }))}
        page={users.data?.page ?? filters.page}
        pageSize={filters.pageSize}
        total={users.data?.total ?? 0}
        onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
        onPageSizeChange={(pageSize) => setFilters((f) => ({ ...f, page: 1, pageSize }))}
        pageSizeOptions={[10, 20, 50, 100]}
        loading={users.isLoading}
        error={users.isError ? t('page.loadError') : undefined}
        onRetry={() => void users.refetch()}
        rowActions={canManage || canReset || canLogout ? rowActions : undefined}
        layout="auto"
      />
      <UserSheet
        open={editing !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        user={editing === 'new' ? null : editing}
        roles={roles}
        onSubmit={save}
      />
      <TemporaryPasswordDialog secret={secret} onClose={() => setSecret(null)} />
    </div>
  );
}

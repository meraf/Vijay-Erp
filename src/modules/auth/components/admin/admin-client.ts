import { apiFetch } from '@/lib/api/client';
import type { PermissionRow, ProfileData, RoleDetail, RoleRow, UserFilters, UserPage, UserRow } from '../../lib/admin-types';

export const adminKeys = {
  users: (filters: UserFilters) => ['admin', 'users', filters] as const,
  usersAll: ['admin', 'users'] as const,
  roles: ['admin', 'roles'] as const,
  role: (key: string) => ['admin', 'role', key] as const,
  permissions: ['admin', 'permissions'] as const,
  me: ['admin', 'me'] as const,
};

export const fetchUsers = (f: UserFilters) =>
  apiFetch<UserPage>('/api/users', { query: { q: f.q, role: f.role === 'all' ? undefined : f.role, status: f.status, sort: f.sort, dir: f.dir, page: f.page, pageSize: f.pageSize } });
export const fetchRoles = async () => (await apiFetch<{ roles: RoleRow[] }>('/api/roles')).roles;
export const fetchRole = (key: string) => apiFetch<RoleDetail>(`/api/roles/${encodeURIComponent(key)}`);
export const fetchPermissions = async () => (await apiFetch<{ permissions: PermissionRow[] }>('/api/permissions')).permissions;
export const fetchMe = () => apiFetch<{ profile: ProfileData }>('/api/me');

export const createUser = (body: { username: string; fullName: string; email: string; locale: string; roles: string[] }) =>
  apiFetch<{ user: UserRow; temporaryPassword: string }>('/api/users', { method: 'POST', body });
export const updateUser = (id: string, body: { fullName?: string; email?: string; locale?: string }) => apiFetch<UserRow>(`/api/users/${id}`, { method: 'PATCH', body, mutationId: true });
export const setUserRoles = (id: string, roles: string[]) => apiFetch<UserRow>(`/api/users/${id}/roles`, { method: 'PUT', body: { roles }, mutationId: true });
export const setUserActive = (id: string, active: boolean) => apiFetch<UserRow>(`/api/users/${id}/active`, { method: 'PUT', body: { active }, mutationId: true });
export const resetUserPassword = (id: string) => apiFetch<{ temporaryPassword: string }>(`/api/users/${id}/reset-password`, { method: 'POST', body: {} });
export const forceUserLogout = (id: string) => apiFetch<{ ended: number }>(`/api/users/${id}/logout`, { method: 'POST', body: {}, mutationId: true });

export const createRole = (body: { key: string; names: Record<string, string>; description: string; permissions: string[] }) => apiFetch<RoleDetail>('/api/roles', { method: 'POST', body, mutationId: true });
export const updateRole = (key: string, body: { names: Record<string, string>; description: string }) => apiFetch<RoleDetail>(`/api/roles/${key}`, { method: 'PATCH', body, mutationId: true });
export const deleteRole = (key: string) => apiFetch<{ deleted: true }>(`/api/roles/${key}`, { method: 'DELETE', mutationId: true });
export const saveRolePermissions = (key: string, permissions: string[]) => apiFetch<RoleDetail>(`/api/roles/${key}/permissions`, { method: 'PUT', body: { permissions }, mutationId: true });

export const saveProfile = (body: { fullName: string; email: string; locale: string }) => apiFetch<{ profile: ProfileData }>('/api/me', { method: 'PATCH', body, mutationId: true });
export const changeMyPassword = (body: { current: string; next: string }) => apiFetch<{ changed: true }>('/api/me/password', { method: 'POST', body, mutationId: true });

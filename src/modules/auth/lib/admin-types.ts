import type { Names } from '@/modules/masterdata/lib/names';

/** What the users, roles and me routes return (see server/admin.ts). Kept apart so client files never import server code. */
export interface UserRow {
  id: string; username: string; fullName: string; email: string | null; locale: 'en' | 'hi' | 'am' | 'om';
  isActive: boolean; mustChangePassword: boolean; locked: boolean; lastLoginAt: string | null; createdAt: string; roles: string[];
}
export interface UserPage { rows: UserRow[]; total: number; page: number; pageSize: number }
export interface RoleRow { key: string; names: Names; description: string; isSystem: boolean; userCount: number; permissionCount: number }
export interface RoleDetail extends RoleRow { permissions: string[]; implicit: boolean }
export interface PermissionRow { key: string; group: string }
export interface ProfileData extends UserRow { sessions: number; roleNames: { key: string; names: Names }[] }

export interface UserFilters { q: string; role: string; status: 'all' | 'active' | 'inactive' | 'locked'; sort: 'fullName' | 'username' | 'lastLoginAt' | 'createdAt'; dir: 'asc' | 'desc'; page: number; pageSize: number }

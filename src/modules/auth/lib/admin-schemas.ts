import { z } from 'zod';
import { localeSchema, usernameSchema } from './schemas';

/**
 * Shared by the users, roles and profile screens and their routes. Messages are keys translated by the form:
 * `users.validation.*` and `roles.form.*`. Plain strings only (no transforms), so the same schema types the form.
 */
const req = 'auth.validation.required';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An existing role. Two characters are allowed because the seeded `hr` role has them. */
export const ROLE_KEY_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
export const roleKeySchema = z.string().trim().regex(ROLE_KEY_PATTERN, 'roles.form.key_invalid');
/** A role an administrator creates: at least 3 characters, as the form says. */
const newRoleKeySchema = roleKeySchema.min(3, 'roles.form.key_invalid');
export const permissionKeySchema = z.string().trim().min(3).max(80).regex(/^[a-z_]+(\.[a-z_]+)+$/);

/** Empty text means "no e-mail". */
export const emailSchema = z.string().trim().max(200, 'users.validation.email_long').refine((v) => v === '' || EMAIL.test(v), 'users.validation.email_invalid');
export const fullNameSchema = z.string().trim().min(2, 'users.validation.name_short').max(120, 'users.validation.name_long');
const roleList = z.array(roleKeySchema).max(30);

export const userCreateSchema = z.object({
  username: usernameSchema,
  fullName: fullNameSchema,
  email: emailSchema.default(''),
  locale: localeSchema.default('en'),
  roles: roleList.default([]),
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({ fullName: fullNameSchema, email: emailSchema, locale: localeSchema })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'users.validation.nothing_to_change');
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const userActiveSchema = z.object({ active: z.boolean() });
export const userRolesSchema = z.object({ roles: roleList });
export const userIdParams = z.object({ id: z.uuid() });

export const USER_STATUSES = ['all', 'active', 'inactive', 'locked'] as const;
export const USER_SORTS = ['fullName', 'username', 'lastLoginAt', 'createdAt'] as const;
export const userListQuery = z.object({
  q: z.string().trim().max(80).default(''),
  role: roleKeySchema.optional().catch(undefined),
  status: z.enum(USER_STATUSES).default('all'),
  sort: z.enum(USER_SORTS).default('fullName'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});
export type UserListQuery = z.infer<typeof userListQuery>;

const nameText = z.string().trim().max(80, 'roles.form.name_long');
export const namesSchema = z.object({
  en: z.string().trim().min(2, 'roles.form.name_required').max(80, 'roles.form.name_long'),
  hi: nameText.optional(),
  am: nameText.optional(),
  om: nameText.optional(),
});
export const roleCreateSchema = z.object({
  key: newRoleKeySchema,
  names: namesSchema,
  description: z.string().trim().max(300, 'roles.form.description_long').default(''),
  permissions: z.array(permissionKeySchema).max(500).default([]),
});
export type RoleCreateInput = z.infer<typeof roleCreateSchema>;

export const roleUpdateSchema = z.object({ names: namesSchema, description: z.string().trim().max(300, 'roles.form.description_long').default('') });
export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;
export const rolePermissionsSchema = z.object({ permissions: z.array(permissionKeySchema).max(500) });
export const roleKeyParams = z.object({ key: z.string().regex(ROLE_KEY_PATTERN) });

export const profileUpdateSchema = z.object({ fullName: fullNameSchema, email: emailSchema, locale: localeSchema });
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export const profilePasswordSchema = z.object({ current: z.string().min(1, req).max(200), next: z.string().min(1, req).max(200) });

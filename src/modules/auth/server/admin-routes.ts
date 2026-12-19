import { apiRoute } from '@/lib/api/route';
import { toClientUser } from '../lib/client-user';
import {
  profilePasswordSchema, profileUpdateSchema, roleCreateSchema, roleKeyParams, rolePermissionsSchema, roleUpdateSchema,
  userActiveSchema, userCreateSchema, userIdParams, userListQuery, userRolesSchema, userUpdateSchema,
} from '../lib/admin-schemas';
import { ADMIN_ROLE, type SessionUser } from '../lib/types';
import {
  createRole, createUser, deleteRole, forceLogout, getProfile, getRole, getUser, listPermissions, listRoles, listUsers, resetUserPassword,
  setRolePermissions, setUserActive, setUserRoles, updateProfile, updateRole, updateUser, type AdminCtx,
} from './admin';
import { readSessionToken } from './cookie';
import { changePassword } from './users';

/** Builds the acting-user context the services need from what `apiRoute` hands every handler. */
function adminCtx(user: SessionUser, c: { now: Date; ip: string; mutationId: string | null }): AdminCtx {
  return {
    actor: { userId: user.id, label: user.fullName, isAdmin: user.roles.includes(ADMIN_ROLE), permissions: user.permissions },
    now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId,
  };
}

// Answers that carry a temporary password are never stored for replay (the stored answer would keep the password).
const NO_REPLAY = { idempotent: false } as const;

// --- users -----------------------------------------------------------------------------------------------------------

/** GET /api/users?q=&role=&status=&sort=&dir=&page=&pageSize= */
export const usersListRoute = apiRoute({ permission: 'users.view', query: userListQuery }, async ({ query, tx, now }) => listUsers(tx, query, now));

/** POST /api/users: creates the account with a one-time temporary password the caller shows once. */
export const usersCreateRoute = apiRoute({ permission: 'users.manage', body: userCreateSchema, withTx: true, successStatus: 201, ...NO_REPLAY }, async (c) => createUser(c.tx, c.body, adminCtx(c.user, c)));

export const userGetRoute = apiRoute({ permission: 'users.view', params: userIdParams }, async ({ params, tx, now }) => getUser(tx, params.id, now));
export const userUpdateRoute = apiRoute({ permission: 'users.manage', params: userIdParams, body: userUpdateSchema, withTx: true }, async (c) => updateUser(c.tx, c.params.id, c.body, adminCtx(c.user, c)));
export const userActiveRoute = apiRoute({ permission: 'users.manage', params: userIdParams, body: userActiveSchema, withTx: true }, async (c) => setUserActive(c.tx, c.params.id, c.body.active, adminCtx(c.user, c)));
export const userRolesRoute = apiRoute({ permission: 'users.manage', params: userIdParams, body: userRolesSchema, withTx: true }, async (c) => setUserRoles(c.tx, c.params.id, c.body.roles, adminCtx(c.user, c)));
export const userResetPasswordRoute = apiRoute(
  { permission: 'users.reset_password', params: userIdParams, withTx: true, rateLimit: { limit: 30, windowSeconds: 300, per: 'user', name: 'users.reset_password' }, ...NO_REPLAY },
  async (c) => resetUserPassword(c.tx, c.params.id, adminCtx(c.user, c)),
);
export const userLogoutRoute = apiRoute({ permission: 'auth.sessions', params: userIdParams, withTx: true }, async (c) => forceLogout(c.tx, c.params.id, adminCtx(c.user, c)));

// --- roles -----------------------------------------------------------------------------------------------------------

/** Role names are needed to show chips and filters, so `users.view` may read the list too. */
export const rolesListRoute = apiRoute({ anyOf: ['roles.view', 'users.view'] }, async ({ tx }) => ({ roles: await listRoles(tx) }));
export const permissionsListRoute = apiRoute({ permission: 'roles.view' }, async ({ tx }) => ({ permissions: await listPermissions(tx) }));
export const roleGetRoute = apiRoute({ permission: 'roles.view', params: roleKeyParams }, async ({ params, tx }) => getRole(tx, params.key));
export const roleCreateRoute = apiRoute({ permission: 'roles.manage', body: roleCreateSchema, withTx: true, successStatus: 201 }, async (c) => createRole(c.tx, c.body, adminCtx(c.user, c)));
export const roleUpdateRoute = apiRoute({ permission: 'roles.manage', params: roleKeyParams, body: roleUpdateSchema, withTx: true }, async (c) => updateRole(c.tx, c.params.key, c.body, adminCtx(c.user, c)));
export const roleDeleteRoute = apiRoute({ permission: 'roles.manage', params: roleKeyParams, withTx: true }, async (c) => deleteRole(c.tx, c.params.key, adminCtx(c.user, c)));
export const rolePermissionsRoute = apiRoute({ permission: 'roles.manage', params: roleKeyParams, body: rolePermissionsSchema, withTx: true }, async (c) => setRolePermissions(c.tx, c.params.key, c.body.permissions, adminCtx(c.user, c)));

// --- me ----------------------------------------------------------------------------------------------------------------

export const meGetRoute = apiRoute({}, async ({ user, tx, now }) => ({ profile: await getProfile(tx, user.id, now), user: toClientUser(user) }));
export const meUpdateRoute = apiRoute({ body: profileUpdateSchema, withTx: true }, async (c) => ({ profile: await updateProfile(c.tx, c.user.id, c.body, adminCtx(c.user, c)) }));
/** POST /api/me/password: same rules as /api/auth/change-password, kept here so the profile screen has one API. */
export const mePasswordRoute = apiRoute(
  { body: profilePasswordSchema, allowPasswordChange: true, withTx: true, rateLimit: { limit: 10, windowSeconds: 300, per: 'user', name: 'auth.change_password' } },
  async ({ body, user, tx, request, now }) => {
    await changePassword(tx, { userId: user.id, current: body.current, next: body.next, token: readSessionToken(request.headers.get('cookie')) ?? undefined, now });
    return { changed: true };
  },
);

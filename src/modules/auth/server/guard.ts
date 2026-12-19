import { redirect } from '@/i18n/navigation';
import { nextQuery } from '../lib/public-paths';
import { can, type SessionUser } from '../lib/types';
import { getCurrentUser } from './current';

export type PageAccess = { ok: true; user: SessionUser } | { ok: false; user: SessionUser };

export interface PageRule {
  locale: string;
  /** Path without locale, kept so sign-in can bring the person back here. */
  path?: string;
  permission?: string;
  anyOf?: readonly string[];
}

/**
 * Server-page check. Nobody signed in goes to the sign-in page; a user who must change the password goes to that
 * page; a signed-in user without the permission gets `ok: false` and the page renders `<ForbiddenView />` without
 * loading any data. Every protected server page calls this first.
 */
export async function pageAccess(rule: PageRule): Promise<PageAccess> {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: `/login${nextQuery(rule.path)}`, locale: rule.locale }) as never;
  if (user.mustChangePassword) return redirect({ href: '/change-password', locale: rule.locale }) as never;
  const allowed = rule.permission ? can(user, rule.permission) : rule.anyOf ? rule.anyOf.some((p) => can(user, p)) : true;
  return allowed ? { ok: true, user } : { ok: false, user };
}

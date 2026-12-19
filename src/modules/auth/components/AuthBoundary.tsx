import type { ReactNode } from 'react';
import { AuthProvider } from '../client/AuthProvider';
import { toClientUser } from '../lib/client-user';
import { getCurrentUser } from '../server/current';

/** Server component: resolves the session once per request and hands the user to client components. */
export async function AuthBoundary({ children }: { children: ReactNode }) {
  const user = await getCurrentUser().catch(() => null);
  return <AuthProvider initialUser={user ? toClientUser(user) : null}>{children}</AuthProvider>;
}

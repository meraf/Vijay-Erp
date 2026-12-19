'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiFetch, UNAUTHORIZED_EVENT } from '@/lib/api/client';
import { offlineRuntime } from '@/modules/offline/client';
import type { ClientUser } from '../lib/client-user';
import { isPublicPath, splitLocale } from '../lib/public-paths';
import { allows, type PermissionRule } from './permission';

interface AuthValue {
  user: ClientUser | null;
  /** Reloads the user and permissions from the server (after a role change, for example). */
  refresh: () => Promise<ClientUser | null>;
  /** True after a request answered 401 while a signed-in page was open: the shell shows a banner instead of leaving. */
  expired: boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

function useAuthValue(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('auth_provider_missing');
  return value;
}

/**
 * Holds the signed-in user for client components (the server layout passes it in). It tells the offline outbox who
 * is signed in, so unsent work is only sent by its owner, and reacts to a 401 from any `apiFetch` call by telling
 * the outbox nobody is signed in and sending the person to the sign-in page.
 */
export function AuthProvider({ initialUser, children }: { initialUser: ClientUser | null; children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(initialUser);
  const [expired, setExpired] = useState(false);
  const userId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    setUser(initialUser);
    if (initialUser) setExpired(false);
  }, [initialUser]);

  useEffect(() => {
    const id = user?.id ?? null;
    if (userId.current === id) return;
    userId.current = id;
    void offlineRuntime().outbox.setUser(id).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    const onUnauthorized = () => {
      const { rest } = splitLocale(window.location.pathname);
      if (isPublicPath(rest)) {
        setUser(null);
        router.replace('/login');
        return;
      }
      // Signed-in page: stay (the person may be mid-form, and unsent work is kept); the banner offers sign-in.
      // The outbox stops sending as this user until the next sign-in re-applies the id.
      setExpired(true);
      userId.current = undefined;
      void offlineRuntime().outbox.setUser(null).catch(() => undefined);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router]);

  const refresh = useCallback(async () => {
    const result = await apiFetch<{ user: ClientUser }>('/api/auth/session');
    setUser(result.user);
    return result.user;
  }, []);

  const value = useMemo(() => ({ user, refresh, expired }), [user, refresh, expired]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** The signed-in user, or null on public pages. */
export const useSessionUser = (): ClientUser | null => useAuthValue().user;

/** True when the server rejected the session while a signed-in page was open. */
export const useSessionExpired = (): boolean => useAuthValue().expired;

export const useRefreshSession = (): (() => Promise<ClientUser | null>) => useAuthValue().refresh;

/** `useCan('inventory.receive')` or `useCan({ anyOf: [...] })`; false when nobody is signed in. */
export function useCan(rule: string | PermissionRule): boolean {
  const user = useSessionUser();
  return allows(user, typeof rule === 'string' ? { permission: rule } : rule);
}

/** Shows its children only when the signed-in user holds the permission(s); otherwise `fallback` (nothing by default). */
export function PermissionGate({ children, fallback = null, ...rule }: PermissionRule & { children: ReactNode; fallback?: ReactNode }) {
  const user = useSessionUser();
  return <>{allows(user, rule) ? children : fallback}</>;
}

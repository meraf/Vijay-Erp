'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiFetch, UNAUTHORIZED_EVENT } from '@/lib/api/client';
import { offlineRuntime } from '@/modules/offline/client';
import type { ClientUser } from '../lib/client-user';
import { allows, type PermissionRule } from './permission';

interface AuthValue {
  user: ClientUser | null;
  /** Reloads the user and permissions from the server (after a role change, for example). */
  refresh: () => Promise<ClientUser | null>;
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
  const userId = useRef<string | null | undefined>(undefined);

  useEffect(() => setUser(initialUser), [initialUser]);

  useEffect(() => {
    const id = user?.id ?? null;
    if (userId.current === id) return;
    userId.current = id;
    void offlineRuntime().outbox.setUser(id).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      router.replace('/login');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router]);

  const refresh = useCallback(async () => {
    const result = await apiFetch<{ user: ClientUser }>('/api/auth/session');
    setUser(result.user);
    return result.user;
  }, []);

  const value = useMemo(() => ({ user, refresh }), [user, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** The signed-in user, or null on public pages. */
export const useSessionUser = (): ClientUser | null => useAuthValue().user;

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

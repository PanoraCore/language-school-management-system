import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, AuthUser, Permission } from '@lsms/shared';
import { api, onSessionExpired, refreshSession, setAccessToken } from '../api/client';

interface AuthState {
  user: AuthUser | null;
  /** 'loading' until the initial silent refresh has finished. */
  status: 'loading' | 'ready';
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then((session) => !cancelled && setUser(session.user))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setStatus('ready'));
    onSessionExpired(() => {
      setUser(null);
      queryClient.clear();
    });
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<AuthResponse>('/auth/login', { email, password });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const can = useCallback(
    (permission: Permission) =>
      !!user && (user.role === 'ADMIN' || (user.role === 'STAFF' && user.permissions.includes(permission))),
    [user],
  );

  const value = useMemo(() => ({ user, status, login, logout, setUser, can }), [user, status, login, logout, can]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** The home path for a role's portal. */
export const portalHome = (role: AuthUser['role']) =>
  role === 'TEACHER' ? '/teacher' : role === 'STUDENT' ? '/student' : '/admin';

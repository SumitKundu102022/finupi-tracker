import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, del, patch, post, refreshSession, setAccessToken, setAuthLostHandler } from './api';
import type { User } from './types';

export interface UpdateProfilePayload {
  name?: string;
  email?: string;
  currentPassword?: string;
  newPassword?: string;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<void>;
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);
interface Session { accessToken: string; user: User }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    sessionStorage.removeItem('findos_dev_token');
  }, []);

  useEffect(() => {
    setAuthLostHandler(clear);
    (async () => {
      // Restore the session from the httpOnly refresh cookie.
      setUser(await refreshSession());
      setLoading(false);
    })();
  }, [clear]);

  const adopt = useCallback((s: Session) => {
    setAccessToken(s.accessToken);
    setUser(s.user);
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    user, loading,
    signIn: async (email, password) => adopt(await post<Session>('/auth/signin', { email, password })),
    signUp: async (name, email, password) => adopt(await post<Session>('/auth/signup', { name, email, password })),
    updateProfile: async (payload) => adopt(await patch<Session>('/auth/me', payload)),
    deleteAccount: async () => {
      await del('/auth/me');
      clear();
    },
    signOut: async () => { try { await api('/auth/logout', { method: 'POST' }); } finally { clear(); } },
  }), [user, loading, clear, adopt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

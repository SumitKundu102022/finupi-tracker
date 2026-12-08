import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { post, refreshSession, setAccessToken, setAuthLostHandler, api } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
interface Session { accessToken: string; user: User }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const clear = useCallback(() => { setAccessToken(null); setUser(null); }, []);

  useEffect(() => {
    setAuthLostHandler(clear);
    (async () => {
      // Restore the session from the httpOnly refresh cookie.
      setUser(await refreshSession());
      setLoading(false);
    })();
  }, [clear]);

  const adopt = (s: Session) => {
    setAccessToken(s.accessToken);
    setUser(s.user);
  };

  const value = useMemo<AuthCtx>(() => ({
    user, loading,
    signIn: async (email, password) => adopt(await post<Session>('/auth/signin', { email, password })),
    signUp: async (name, email, password) => adopt(await post<Session>('/auth/signup', { name, email, password })),
    signOut: async () => { try { await api('/auth/logout', { method: 'POST' }); } finally { clear(); } },
  }), [user, loading, clear]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

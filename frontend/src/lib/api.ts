import type { User } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: string[]) {
    super(message);
  }
}

let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;
let refreshing: Promise<User | null> | null = null;

export const setAccessToken = (t: string | null) => { accessToken = t; };
export const setAuthLostHandler = (fn: () => void) => { onAuthLost = fn; };

export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_BASE = `${API_ORIGIN}/api`;

async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
}

async function fetchRefreshToken(): Promise<User | null> {
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) return null;
      if (res.ok) {
        const data = await res.json();
        accessToken = data.accessToken;
        return data.user as User;
      }
      if ((res.status === 429 || res.status >= 500) && attempt + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return null;
    } catch {
      if (attempt + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return null;
    }
  }
  return null;
}

/** Single-flight refresh using the httpOnly refresh cookie (serialized across tabs when supported). */
export function refreshSession(): Promise<User | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
        if (locks?.request) {
          return await locks.request('findos_auth_refresh', fetchRefreshToken);
        }
        return await fetchRefreshToken();
      } finally {
        setTimeout(() => { refreshing = null; }, 0);
      }
    })();
  }
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await request(path, init);
  if (res.status === 401 && !path.startsWith('/auth/')) {
    if (await refreshSession()) res = await request(path, init);
    else { onAuthLost?.(); }
  }
  if (!res.ok) {
    let body: { error?: string; code?: string; details?: string[] } = {};
    try { body = await res.json(); } catch { /* empty */ }
    throw new ApiError(res.status, body.error || `Request failed (${res.status})`, body.code, body.details);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const post = <T,>(path: string, data?: unknown, init: RequestInit = {}) =>
  api<T>(path, { ...init, method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });

export const patch = <T,>(path: string, data: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });

export const del = (path: string) => api<void>(path, { method: 'DELETE' });

import { createContext, useContext, useState, useCallback, ReactNode } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthContextValue {
  token:           string | null;
  isAuthenticated: boolean;
  login:           (username: string, password: string) => Promise<void>;
  logout:          () => void;
  authFetch:       (input: RequestInfo, init?: RequestInit) => Promise<Response>;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_KEY    = 'disk_jwt';
const BACKEND_URL  = 'http://localhost:3117';

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  // Rehydrate from localStorage on first load so refresh doesn't log you out
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY)
  );

  // ── logout ────────────────────────────────────────────────────────────────
  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
  }, []);

  // ── login ─────────────────────────────────────────────────────────────────
  // POSTs credentials to Spring Boot → expects { token: "eyJ..." }
  const login = useCallback(async (username: string, password: string) => {
    const res = await fetch(`${BACKEND_URL}/auth/login`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ username, password }),
    });

    if (!res.ok) {
      // Surface the backend error message if provided
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.message || 'Invalid username or password');
    }

    // ✅ FIX STARTS HERE
      const data = await res.json();
      localStorage.setItem(TOKEN_KEY, data.token);
      localStorage.setItem("username", data.username);
      localStorage.setItem("clientId", data.clientId);
      setToken(data.token);
    setToken(jwt);
  }, []);

  // ── authFetch ─────────────────────────────────────────────────────────────
  // Drop-in replacement for fetch() that:
  //   1. Attaches Authorization: Bearer <token> to every request
  //   2. Auto-logs out on 401 / 403
  const authFetch = useCallback(
    async (input: RequestInfo, init: RequestInit = {}): Promise<Response> => {
      const res = await fetch(input, {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.status === 401 || res.status === 403) {
        logout();
      }

      return res;
    },
    [token, logout]
  );

  return (
    <AuthContext.Provider value={{ token, isAuthenticated: !!token, login, logout, authFetch }}>
      {children}
    </AuthContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

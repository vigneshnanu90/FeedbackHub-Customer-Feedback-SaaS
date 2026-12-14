import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api, {
  clearStoredTokens,
  getAccessToken,
  getErrorStatus,
  getRefreshToken,
  setStoredTokens,
} from '../services/api';
import type { LoginRequest, RegisterRequest, TokenPair, UserOut } from '../types';

export interface AuthContextValue {
  user: UserOut | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /**
   * True when stored tokens exist but restoring the session failed for a reason other than 401
   * (server down, network error). Tokens are kept so a retry can succeed.
   */
  sessionError: boolean;
  /** Retry restoring the stored session after a `sessionError`. */
  retrySession: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserOut>;
  register: (data: RegisterRequest) => Promise<UserOut>;
  logout: () => Promise<void>;
  /** Store a token pair (e.g. from the OAuth callback) and load the user. */
  setTokens: (accessToken: string, refreshToken: string) => Promise<UserOut>;
  /** Re-fetch /auth/me (e.g. after a profile update). Returns null if not signed in. */
  refreshUser: () => Promise<UserOut | null>;
  /** Replace the cached user locally (e.g. with a PUT /auth/me response). */
  setUser: (user: UserOut | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function fetchMe(): Promise<UserOut> {
  const { data } = await api.get<UserOut>('/auth/me');
  return data;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserOut | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAccessToken() || getRefreshToken()));
  const [sessionError, setSessionError] = useState<boolean>(false);

  /** Apply a failed /auth/me during session restore: only a 401 forgets the stored tokens. */
  const handleRestoreFailure = useCallback((err: unknown): void => {
    setUser(null);
    if (getErrorStatus(err) === 401) {
      // The session is really gone (the refresh attempt failed too): forget the tokens.
      clearStoredTokens();
      setSessionError(false);
    } else {
      // Server/network trouble: keep the tokens so the session can be restored later.
      setSessionError(true);
    }
  }, []);

  // Restore the session on first load.
  useEffect(() => {
    if (!getAccessToken() && !getRefreshToken()) {
      return;
    }
    let cancelled = false;
    fetchMe()
      .then((me) => {
        if (!cancelled) {
          setUser(me);
          setSessionError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) handleRestoreFailure(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [handleRestoreFailure]);

  const retrySession = useCallback(async (): Promise<void> => {
    if (!getAccessToken() && !getRefreshToken()) {
      setSessionError(false);
      return;
    }
    setIsLoading(true);
    try {
      const me = await fetchMe();
      setUser(me);
      setSessionError(false);
    } catch (err: unknown) {
      handleRestoreFailure(err);
    } finally {
      setIsLoading(false);
    }
  }, [handleRestoreFailure]);

  const applyTokens = useCallback(async (accessToken: string, refreshToken: string): Promise<UserOut> => {
    setStoredTokens(accessToken, refreshToken);
    try {
      const me = await fetchMe();
      setUser(me);
      setSessionError(false);
      return me;
    } catch (err: unknown) {
      clearStoredTokens();
      setUser(null);
      throw err;
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<UserOut> => {
      const body: LoginRequest = { email, password };
      const { data } = await api.post<TokenPair>('/auth/login', body);
      return applyTokens(data.access_token, data.refresh_token);
    },
    [applyTokens],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<UserOut> => {
      const { data } = await api.post<TokenPair>('/auth/register', payload);
      return applyTokens(data.access_token, data.refresh_token);
    },
    [applyTokens],
  );

  const setTokens = useCallback(
    async (accessToken: string, refreshToken: string): Promise<UserOut> => {
      setIsLoading(true);
      try {
        return await applyTokens(accessToken, refreshToken);
      } finally {
        setIsLoading(false);
      }
    },
    [applyTokens],
  );

  const refreshUser = useCallback(async (): Promise<UserOut | null> => {
    if (!getAccessToken() && !getRefreshToken()) {
      setUser(null);
      return null;
    }
    const me = await fetchMe();
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      try {
        await api.post('/auth/logout', { refresh_token: refreshToken });
      } catch {
        // Logout is best-effort; local state is cleared regardless.
      }
    }
    clearStoredTokens();
    setUser(null);
    setSessionError(false);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      sessionError,
      retrySession,
      login,
      register,
      logout,
      setTokens,
      refreshUser,
      setUser,
    }),
    [user, isLoading, sessionError, retrySession, login, register, logout, setTokens, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

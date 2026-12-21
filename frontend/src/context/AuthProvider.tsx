import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { fetchCurrentUser, loginUser, registerUser } from '../api/auth';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setLogoutHandler,
  setTokens,
} from '../api/client';
import type { LoginPayload, RegisterPayload, User } from '../types/auth';
import { clearAllInterviewDrafts } from '../utils/interviewDrafts';
import { cancelSpeechSynthesis } from '../utils/voiceSupport';
import { AuthContext } from './authContext';

// Note: Tokens are stored in localStorage for MVP simplicity.
// In production, httpOnly + Secure + SameSite cookies are recommended.

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return Boolean(getAccessToken() || getRefreshToken());
  });

  const logout = useCallback(() => {
    cancelSpeechSynthesis();
    clearTokens();
    clearAllInterviewDrafts();
    setUser(null);
  }, []);

  useEffect(() => {
    setLogoutHandler(logout);
    return () => {
      setLogoutHandler(null);
    };
  }, [logout]);

  useEffect(() => {
    let active = true;
    const hasToken = Boolean(getAccessToken() || getRefreshToken());

    if (!hasToken) {
      return;
    }

    fetchCurrentUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
        }
      })
      .catch(() => {
        if (active) {
          clearTokens();
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    const tokens = await loginUser(payload);
    setTokens(tokens.access, tokens.refresh);
    try {
      const currentUser = await fetchCurrentUser();
      setUser(currentUser);
    } catch (error) {
      clearTokens();
      setUser(null);
      throw error;
    }
  }, []);

  const register = useCallback(
    async (payload: RegisterPayload) => {
      await registerUser(payload);
      await login({ email: payload.email, password: payload.password });
    },
    [login],
  );

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      logout,
    }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

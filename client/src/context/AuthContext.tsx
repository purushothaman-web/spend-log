import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest, setApiAccessToken, setSessionExpiredHandler } from '../lib/apiClient';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar: string;
  isVerified: boolean;
  totpEnabled: boolean;
  hasGoogleLinked: boolean;
  hasPassword: boolean;
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  initializing: boolean;
  login: (
    email: string,
    password: string,
    twoFactor?: { totpCode?: string; recoveryCode?: string }
  ) => Promise<{ requiresTwoFactor?: boolean }>;
  loginWithGoogle: (idToken: string, codes?: { totpCode?: string; recoveryCode?: string }) => Promise<boolean>;
  register: (email: string, password: string, name?: string) => Promise<string>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);

  const clearSessionState = useCallback(() => {
    setApiAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(clearSessionState);
  }, [clearSessionState]);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ token: string; user: AuthUser }>('/api/v1/auth/refresh', {
        method: 'POST',
      });
      setApiAccessToken(data.token);
      setUser(data.user);
    } catch {
      clearSessionState();
    } finally {
      setInitializing(false);
    }
  }, [clearSessionState]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (
    email: string,
    password: string,
    twoFactor?: { totpCode?: string; recoveryCode?: string }
  ) => {
    const data = await apiRequest<{
      requiresTwoFactor?: boolean;
      token?: string;
      user?: AuthUser;
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        ...(twoFactor?.totpCode ? { totpCode: twoFactor.totpCode } : {}),
        ...(twoFactor?.recoveryCode ? { recoveryCode: twoFactor.recoveryCode } : {}),
      }),
    });

    if (data.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }
    if (data.token && data.user) {
      setApiAccessToken(data.token);
      setUser(data.user);
    }
    return {};
  };

  const loginWithGoogle = async (idToken: string, codes?: { totpCode?: string; recoveryCode?: string }) => {
    const data = await apiRequest<{ requiresTwoFactor: true } | { token: string; user: AuthUser }>('/api/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, ...codes }),
    });
    if ('requiresTwoFactor' in data) return false;
    setApiAccessToken(data.token);
    setUser(data.user);
    return true;
  };

  const register = async (email: string, password: string, name?: string) => {
    const data = await apiRequest<{ message: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
    return data.message;
  };

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout; still clear local state
    } finally {
      clearSessionState();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        initializing,
        login,
        loginWithGoogle,
        register,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

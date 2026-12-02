import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setSessionExpiredHandler } from '../api/client';
import type { AuthUser, UnitFilter } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  selectedUnit: UnitFilter;
  setSelectedUnit: (unit: UnitFilter) => void;
  logoutReason: string | null;
  clearLogoutReason: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: (reason?: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function computeDefaultUnit(u: AuthUser): UnitFilter {
  if (u.role === 'DONO') {
    return 'ALL';
  }
  if (u.allowedUnits.length === 1) {
    return u.allowedUnits[0];
  }
  return 'ALL';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedUnit, setSelectedUnitState] = useState<UnitFilter>('ALL');
  const [logoutReason, setLogoutReason] = useState<string | null>(null);

  const applyUser = useCallback((u: AuthUser | null) => {
    setUser(u);
    if (u) {
      setSelectedUnitState(computeDefaultUnit(u));
    } else {
      setSelectedUnitState('ALL');
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      applyUser(res.user);
    } catch {
      applyUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    setSessionExpiredHandler((reason) => {
      applyUser(null);
      if (reason === 'inactivity') {
        setLogoutReason('Sua sessão foi encerrada automaticamente por inatividade.');
      } else {
        setLogoutReason('Sua sessão expirou. Faça login novamente.');
      }
    });
    return () => setSessionExpiredHandler(null);
  }, [applyUser]);

  const setSelectedUnit = useCallback(
    (unit: UnitFilter) => {
      if (!user) return;
      if (user.role === 'DONO') {
        setSelectedUnitState(unit);
        return;
      }
      // Instructor can only select units explicitly allowed by the server
      if (unit === 'ALL') {
        setSelectedUnitState(user.allowedUnits.length === 1 ? user.allowedUnits[0] : 'ALL');
      } else if (user.allowedUnits.includes(unit)) {
        setSelectedUnitState(unit);
      }
    },
    [user]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setLogoutReason(null);
      applyUser(res.user);
      return res.user;
    },
    [applyUser]
  );

  const logout = useCallback(
    async (reason?: string) => {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // Ignore if session already expired
      } finally {
        applyUser(null);
        if (reason === 'inactivity') {
          setLogoutReason('Sua sessão foi encerrada automaticamente por inatividade.');
        }
      }
    },
    [applyUser]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        selectedUnit,
        setSelectedUnit,
        logoutReason,
        clearLogoutReason: () => setLogoutReason(null),
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}

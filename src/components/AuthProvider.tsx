'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/types/snapfix';

const AuthModal = dynamic(() => import('./AuthModal'), { ssr: false });

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  openAuthModal: (defaultTab?: 'login' | 'register') => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'login' | 'register'>('login');

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const openAuthModal = useCallback((defaultTab: 'login' | 'register' = 'login') => {
    setModalTab(defaultTab);
    setModalOpen(true);
  }, []);

  const logout = useCallback(async () => {
    await Promise.all([
      apiFetch('/api/auth/logout', { method: 'POST' }),
      import('@/lib/firebase-client')
        .then((m) => m.signOutFirebase())
        .catch(() => undefined),
    ]);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, openAuthModal, refreshUser, logout }}
    >
      {children}
      {modalOpen && (
        <AuthModal
          open={modalOpen}
          defaultTab={modalTab}
          onClose={() => setModalOpen(false)}
          onAuthenticated={(authenticatedUser) => {
            setUser(authenticatedUser);
            setModalOpen(false);
          }}
        />
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}

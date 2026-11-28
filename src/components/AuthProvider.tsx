'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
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
  const router = useRouter();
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
    let active = true;

    async function bootstrapSession() {
      try {
        const fbMod = await import('@/lib/firebase-client');
        const pendingGoogle = await fbMod.consumePendingGoogleRedirect();
        if (pendingGoogle && active) {
          const { result, context } = pendingGoogle;
          const loginRes = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({
              mode: 'google',
              role: context.role,
              email: result.email,
              name: context.name || result.name,
              phone: context.phone,
              specialty: context.specialty,
              avatarUrl: result.avatarUrl,
              pinToken: context.pinToken,
              masterPinToken: context.masterPinToken,
              firebaseIdToken: result.idToken,
            }),
          });
          if (active) {
            setUser(loginRes.user);
            setLoading(false);
            if (context.nextPath) {
              router.push(context.nextPath);
            }
          }
          return;
        }
      } catch {
        // Continúa cargando la sesión normal del servidor
      }

      if (active) {
        await refreshUser();
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, [refreshUser, router]);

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

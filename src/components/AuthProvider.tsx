'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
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
  const hadSessionRef = useRef(false);
  const intentionalLogoutRef = useRef(false);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
      if (data.user) {
        hadSessionRef.current = true;
        intentionalLogoutRef.current = false;
        setUser(data.user);
      } else {
        const wasLoggedIn = hadSessionRef.current && !intentionalLogoutRef.current;
        hadSessionRef.current = false;
        setUser(null);
        if (wasLoggedIn) {
          import('@/lib/firebase-client')
            .then((m) => m.signOutFirebase())
            .catch(() => undefined);
          router.replace('/');
        }
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [router]);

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
              keepSignedIn: context.keepSignedIn !== false,
            }),
          });
          if (active) {
            hadSessionRef.current = true;
            intentionalLogoutRef.current = false;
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

  // Verifica en segundo plano si la cuenta fue eliminada o suspendida para redirigir al inicio
  useEffect(() => {
    if (!user) return;
    let active = true;
    const verifyStillActive = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
        if (!active) return;
        if (!data.user && hadSessionRef.current && !intentionalLogoutRef.current) {
          hadSessionRef.current = false;
          setUser(null);
          import('@/lib/firebase-client')
            .then((m) => m.signOutFirebase())
            .catch(() => undefined);
          router.replace('/');
        } else if (data.user) {
          setUser((prev) => {
            if (
              prev &&
              prev.id === data.user?.id &&
              prev.phone === data.user?.phone &&
              prev.phoneVerified === data.user?.phoneVerified &&
              prev.emailVerified === data.user?.emailVerified &&
              prev.name === data.user?.name
            ) {
              return prev;
            }
            return data.user;
          });
        }
      } catch {
        // Ignora errores transitorios de red
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyStillActive();
      }
    };
    const onFocus = () => void verifyStillActive();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => void verifyStillActive(), 20_000);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [router, user]);

  const openAuthModal = useCallback((defaultTab: 'login' | 'register' = 'login') => {
    setModalTab(defaultTab);
    setModalOpen(true);
  }, []);

  const logout = useCallback(async () => {
    intentionalLogoutRef.current = true;
    hadSessionRef.current = false;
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
            hadSessionRef.current = true;
            intentionalLogoutRef.current = false;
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

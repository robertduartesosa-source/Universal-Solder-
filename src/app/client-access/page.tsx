'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Smartphone, Zap } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

function detectStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const cap = (window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true ||
    cap?.isNativePlatform?.() === true
  );
}

function ClientAccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const [inInstalledApp, setInInstalledApp] = useState(false);

  const orderParam =
    searchParams.get('maintenanceOrder')?.trim() ||
    searchParams.get('order')?.trim() ||
    '';
  const explicitNext = sanitizeNextPath(searchParams.get('next'));

  const targetPath = useMemo(() => {
    if (orderParam) {
      return `/track/${encodeURIComponent(orderParam)}`;
    }
    return explicitNext || '/dashboard';
  }, [explicitNext, orderParam]);

  const clientLoginPath = useMemo(() => {
    const params = new URLSearchParams();
    params.set('portal', 'client');
    params.set('next', targetPath);
    return `/?${params.toString()}`;
  }, [targetPath]);

  useEffect(() => {
    setInInstalledApp(detectStandaloneApp());
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (user && user.emailVerified !== false) {
      router.replace(targetPath);
      return;
    }
    router.replace(clientLoginPath);
  }, [authLoading, clientLoginPath, router, targetPath, user]);

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md items-center justify-center py-6">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-kickoff">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm">
          {inInstalledApp ? (
            <Smartphone className="h-6 w-6" />
          ) : (
            <Zap className="h-6 w-6 fill-slate-950" />
          )}
        </span>

        <h1 className="mt-3 text-xl font-black tracking-tight text-slate-950">
          {inInstalledApp
            ? t('Continuando en la app UniversSolder...', 'Continuing in the UniversSolder App...')
            : t('Abriendo tu Portal de Clientes...', 'Opening your Client Portal...')}
        </h1>
        <p className="mt-1.5 text-xs text-slate-500">
          {user
            ? t(
                'Sesión detectada. Te llevamos directo a tus órdenes.',
                'Active session detected. Taking you straight to your orders.'
              )
            : t(
                'Te redirigimos al inicio de sesión de clientes.',
                'Redirecting you to Client Sign In.'
              )}
        </p>

        <div className="mt-5 flex justify-center">
          <Link
            href={user ? targetPath : clientLoginPath}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-snap-green px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
          >
            {user
              ? t('Continuar ahora', 'Continue now')
              : t('Ir a Iniciar Sesión', 'Go to Sign In')}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function ClientAccessFallback() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md items-center justify-center py-6">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-7 text-center text-xs text-slate-500 shadow-kickoff">
        {t('Abriendo tu Portal de Clientes...', 'Opening your Client Portal...')}
      </div>
    </div>
  );
}

export default function ClientAccessPage() {
  return (
    <Suspense fallback={<ClientAccessFallback />}>
      <ClientAccessContent />
    </Suspense>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Camera,
  ScanBarcode,
  LayoutDashboard,
  Wrench,
  LogOut,
  Zap,
  Home,
  Crown,
  Globe,
  ChevronLeft,
  Download,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { useLanguage } from './LanguageProvider';
import {
  PWA_OPEN_INSTALL_EVENT,
  PWA_STATE_CHANGE_EVENT,
  type PwaInstallStateDetail,
} from './AppInstallBridge';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { locale, setLocale, t } = useLanguage();
  const [canInstallMobileApp, setCanInstallMobileApp] = useState(false);

  const isMaster = user?.role === 'MASTER_ADMIN';
  const isTech = user?.role === 'TECHNICIAN' || user?.role === 'ADMIN';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cached = (
      window as unknown as { __universsolderPwaState?: PwaInstallStateDetail }
    ).__universsolderPwaState;
    if (cached) {
      setCanInstallMobileApp(cached.canInstall);
    }

    const onState = (e: Event) => {
      const detail = (e as CustomEvent<PwaInstallStateDetail>).detail;
      if (detail) {
        setCanInstallMobileApp(detail.canInstall);
      }
    };
    window.addEventListener(PWA_STATE_CHANGE_EVENT, onState);
    return () => window.removeEventListener(PWA_STATE_CHANGE_EVENT, onState);
  }, []);

  const navItems = isMaster
    ? [
        {
          href: '/master-admin',
          label: t('Admin Máster', 'Master Admin'),
          mobileLabel: t('Máster', 'Master'),
          icon: Crown,
        },
        {
          href: '/admin',
          label: t('Portal Taller', 'Workshop'),
          mobileLabel: t('Taller', 'Workshop'),
          icon: Wrench,
        },
        {
          href: '/track',
          label: t('Rastrear Orden', 'Track Order'),
          mobileLabel: t('Rastrear', 'Track'),
          icon: ScanBarcode,
        },
      ]
    : isTech
      ? [
          {
            href: '/admin',
            label: t('Portal Técnico', 'Tech Portal'),
            mobileLabel: t('Taller', 'Workshop'),
            icon: Wrench,
          },
          {
            href: '/track',
            label: t('Rastrear Orden', 'Track Order'),
            mobileLabel: t('Rastrear', 'Track'),
            icon: ScanBarcode,
          },
        ]
      : user
        ? [
            {
              href: '/dashboard',
              label: t('Portal Cliente', 'Client Portal'),
              mobileLabel: t('Portal', 'Portal'),
              icon: LayoutDashboard,
            },
            {
              href: '/diagnose',
              label: t('Nueva Orden', 'New Order'),
              mobileLabel: t('Cotizar', 'Quote'),
              icon: Camera,
            },
            {
              href: '/track',
              label: t('Rastrear Orden', 'Track Order'),
              mobileLabel: t('Rastrear', 'Track'),
              icon: ScanBarcode,
            },
          ]
        : [
            {
              href: '/',
              label: t('Bienvenida', 'Welcome'),
              mobileLabel: t('Inicio', 'Home'),
              icon: Home,
            },
            {
              href: '/diagnose?quote=1',
              label: t('Cotizar', 'Get Quote'),
              mobileLabel: t('Cotizar', 'Quote'),
              icon: Camera,
            },
            {
              href: '/track',
              label: t('Rastrear Orden', 'Track Order'),
              mobileLabel: t('Rastrear', 'Track'),
              icon: ScanBarcode,
            },
          ];

  // Rutas raíz de cada perfil donde el encabezado móvil muestra la marca en lugar de botón Atrás
  const isMobileRootScreen =
    pathname === '/' ||
    pathname === '/dashboard' ||
    pathname === '/admin' ||
    pathname === '/master-admin';

  const getMobileScreenTitle = (): string => {
    if (pathname?.startsWith('/diagnose')) {
      return user ? t('Nueva Orden', 'New Order') : t('Cotizar Equipo', 'Get a Quote');
    }
    if (pathname?.startsWith('/track/')) {
      return t('Detalle de Orden', 'Order Status');
    }
    if (pathname === '/track') {
      return t('Rastrear Orden', 'Track Order');
    }
    if (pathname?.startsWith('/client-access')) {
      return t('Acceso Cliente', 'Client Access');
    }
    if (pathname?.startsWith('/verify-email')) {
      return t('Verificar Correo', 'Verify Email');
    }
    return 'UniversSolder';
  };

  function handleMobileBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(isMaster ? '/master-admin' : isTech ? '/admin' : user ? '/dashboard' : '/');
    }
  }

  function handleMobileInstallTrigger() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(PWA_OPEN_INSTALL_EVENT));
  }

  async function handleLogout() {
    await logout();
    router.push('/');
  }

  return (
    <>
      {/* =====================================================================
          ENCABEZADO DE ESCRITORIO (>= 768px) — Web normal intacta en PC
         ===================================================================== */}
      <header className="no-print sticky top-0 z-40 hidden border-b border-slate-200 bg-white md:block">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-snap-green text-slate-950 shadow-sm">
              <Zap className="h-5 w-5 fill-slate-950" />
            </span>
            <div className="leading-none">
              <span className="text-lg font-extrabold tracking-tight text-slate-950">
                Univers<span className="text-snap-green-dark">Solder</span>
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                {t('Omaha Lab · Reparaciones', 'Omaha Lab · Repair')}
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const baseHref = item.href.split('?')[0];
              const active =
                baseHref === '/'
                  ? pathname === '/'
                  : pathname === baseHref || pathname?.startsWith(`${baseHref}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? 'bg-snap-green-soft text-snap-green-dark'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {/* Selector de idioma ES / EN únicamente */}
            <div
              role="group"
              aria-label={t('Cambiar idioma', 'Change language')}
              className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5"
            >
              <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => setLocale('es')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                  locale === 'es'
                    ? 'bg-snap-green text-slate-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                  locale === 'en'
                    ? 'bg-snap-green text-slate-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            {user && (
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <p className="text-xs font-bold text-slate-900">{user.name}</p>
                  <p className="text-[11px] font-semibold text-snap-green-dark">
                    {isMaster
                      ? t('Admin Máster', 'Master Admin')
                      : isTech
                        ? t('Técnico', 'Technician')
                        : t('Cliente', 'Client')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title={t('Cerrar sesión', 'Sign out')}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('Salir', 'Sign out')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* =====================================================================
          APP BAR NATIVA DE TELÉFONO (< 768px exclusivamente)
         ===================================================================== */}
      <header className="no-print mobile-app-header sticky top-0 z-40 border-b border-slate-200 bg-white md:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-3.5">
          {isMobileRootScreen ? (
            <Link
              href={isMaster ? '/master-admin' : isTech ? '/admin' : user ? '/dashboard' : '/'}
              className="flex min-w-0 items-center gap-2.5 active:opacity-80"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-snap-green text-slate-950 shadow-sm">
                <Zap className="h-4 w-4 fill-slate-950" />
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-[16px] font-extrabold tracking-tight text-slate-950">
                  Univers<span className="text-snap-green-dark">Solder</span>
                </span>
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {user
                    ? isMaster
                      ? t('Admin Máster', 'Master Admin')
                      : isTech
                        ? t('Portal Taller', 'Workshop')
                        : user.name
                    : t('Omaha Lab · App', 'Omaha Lab · App')}
                </span>
              </div>
            </Link>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={handleMobileBack}
                aria-label={t('Regresar', 'Go back')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-800 transition active:scale-90"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="truncate text-[15px] font-extrabold tracking-tight text-slate-950">
                {getMobileScreenTitle()}
              </span>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1.5">
            {canInstallMobileApp && (
              <button
                type="button"
                onClick={handleMobileInstallTrigger}
                className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-1.5 text-[11px] font-extrabold text-snap-green-dark ring-1 ring-snap-green-border transition active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('App', 'App')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}
              aria-label={t('Cambiar idioma', 'Switch language')}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-extrabold text-slate-700 transition active:scale-95"
            >
              <Globe className="h-3.5 w-3.5 text-snap-green-dark" />
              <span>{locale.toUpperCase()}</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label={t('Cerrar sesión', 'Sign out')}
                title={t('Cerrar sesión', 'Sign out')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition active:scale-90"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* =====================================================================
          DOCK INFERIOR NATIVO DE TELÉFONO (< 768px exclusivamente)
         ===================================================================== */}
      <nav
        aria-label={t('Navegación principal móvil', 'Mobile bottom navigation')}
        className="no-print mobile-app-tabbar fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white px-2 pt-1.5 md:hidden"
      >
        <div
          className="mx-auto grid max-w-md gap-1"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const baseHref = item.href.split('?')[0];
            const active =
              baseHref === '/'
                ? pathname === '/'
                : pathname === baseHref || pathname?.startsWith(`${baseHref}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[10px] font-bold transition active:scale-95 ${
                  active ? 'text-snap-green-dark' : 'text-slate-500'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-snap-green"
                  />
                )}
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                    active ? 'bg-snap-green-soft text-snap-green-dark' : 'bg-transparent'
                  }`}
                >
                  <Icon className={`h-[18px] w-[18px] ${active ? 'stroke-[2.4]' : 'stroke-[2]'}`} />
                </span>
                <span className="leading-none">{item.mobileLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

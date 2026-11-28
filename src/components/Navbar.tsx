'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Camera,
  ScanBarcode,
  LayoutDashboard,
  Wrench,
  LogOut,
  Zap,
  UserCircle2,
  Home,
  Crown,
  Globe,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { useLanguage } from './LanguageProvider';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { locale, setLocale, t } = useLanguage();

  const isMaster = user?.role === 'MASTER_ADMIN';
  const isTech = user?.role === 'TECHNICIAN' || user?.role === 'ADMIN';

  const navItems = isMaster
    ? [
        { href: '/master-admin', label: t('Admin Máster', 'Master Admin'), icon: Crown },
        { href: '/admin', label: t('Portal Taller', 'Workshop'), icon: Wrench },
        { href: '/track', label: t('Rastrear Orden', 'Track Order'), icon: ScanBarcode },
      ]
    : isTech
      ? [
          { href: '/admin', label: t('Portal Técnico', 'Tech Portal'), icon: Wrench },
          { href: '/track', label: t('Rastrear Orden', 'Track Order'), icon: ScanBarcode },
        ]
      : user
        ? [
            { href: '/dashboard', label: t('Portal Cliente', 'Client Portal'), icon: LayoutDashboard },
            { href: '/diagnose', label: t('Nueva Orden', 'New Order'), icon: Camera },
            { href: '/track', label: t('Rastrear Orden', 'Track Order'), icon: ScanBarcode },
          ]
        : [
            { href: '/', label: t('Bienvenida', 'Welcome'), icon: Home },
            { href: '/diagnose?quote=1', label: t('Cotizar', 'Get Quote'), icon: Camera },
            { href: '/track', label: t('Rastrear Orden', 'Track Order'), icon: ScanBarcode },
          ];

  async function handleLogout() {
    await logout();
    router.push('/');
  }

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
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

          <nav className="hidden items-center gap-1 md:flex">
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
              <Globe className="ml-2 mr-1 hidden h-3.5 w-3.5 text-slate-400 sm:block" />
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

            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden text-right sm:block">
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
                  <span className="hidden sm:inline">{t('Salir', 'Sign out')}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/"
                className="flex items-center gap-2 rounded-full bg-slate-950 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-snap-green hover:text-slate-950 sm:px-4 sm:text-sm"
              >
                <UserCircle2 className="h-4 w-4" />
                {t('Ingresar', 'Sign in')}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Barra inferior Mobile-First */}
      <nav className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-md md:hidden">
        <div
          className="grid gap-1"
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
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  active ? 'text-snap-green-dark' : 'text-slate-500'
                }`}
              >
                <Icon className={`mb-0.5 h-5 w-5 ${active ? 'stroke-[2.4]' : ''}`} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

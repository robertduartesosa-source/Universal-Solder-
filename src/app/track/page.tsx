'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ScanBarcode, Search, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { normalizeOrderKey } from '@/lib/order-key';

export default function TrackSearchPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = normalizeOrderKey(query);
    if (!cleaned) return;
    setQuery(cleaned);
    router.push(`/track/${encodeURIComponent(cleaned)}`);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-snap-green-soft px-3.5 py-1 text-xs font-bold text-snap-green-dark">
          <ScanBarcode className="h-3.5 w-3.5" />
          {t('Rastreo de Órdenes UniversSolder', 'UniversSolder Order Tracking')}
        </div>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950">
          {t('Rastrea tu equipo en tiempo real', 'Track your device in real time')}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {t(
            'Ingresa tu Número de Orden (SFX-YYYY-NNNNN), tu Código de Garantía (WAR-YYYY-NNNNN) o tu guía UPS (compatible con lector láser).',
            'Enter your Order Number (SFX-YYYY-NNNNN), Warranty Code (WAR-YYYY-NNNNN), or UPS tracking number (laser scanner ready).'
          )}
        </p>

        <form onSubmit={handleSearch} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
            <input
              type="text"
              data-barcode-scan-input="true"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="SFX-2026-00000 / WAR-2026-00000 / 1Z..."
              className="w-full rounded-2xl border border-slate-200 py-3.5 pl-12 pr-4 font-mono text-sm uppercase text-slate-950 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-6 py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
          >
            {t('Consultar', 'Track')}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-extrabold text-slate-950">
              {t(
                '¿Buscas tus órdenes registradas?',
                'Looking for your registered orders?'
              )}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(
                'Accede con tu cuenta verificada al Portal de Clientes para ver tu historial real, garantías y citas de mantenimiento.',
                'Sign in with your verified account to the Client Portal to view your real order history, warranties, and maintenance appointments.'
              )}
            </p>
          </div>
        </div>
        <Link
          href={user ? '/dashboard' : '/?portal=client&next=%2Fdashboard'}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-950 px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950"
        >
          {user
            ? t('Ir a Mis Órdenes', 'Go to My Orders')
            : t('Iniciar Sesión en Portal Cliente', 'Sign In to Client Portal')}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

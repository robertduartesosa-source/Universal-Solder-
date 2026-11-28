'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import DeviceCaptureWizard from '@/components/DeviceCaptureWizard';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';

export default function DiagnosePage() {
  const { user, loading } = useAuth();
  const { t } = useLanguage();

  const isVerifiedUser =
    Boolean(user) &&
    (user?.authProvider === 'google' ||
      user?.authProvider === 'phone' ||
      user?.authProvider === 'anonymous' ||
      user?.emailVerified === true);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print">
        <p className="text-xs font-extrabold uppercase tracking-widest text-snap-green-dark">
          {t('Flujo de Solicitud UniversSolder', 'UniversSolder Repair Request')}
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          {t(
            'Nueva Orden de Reparación y Evaluación Técnica',
            'New Repair Order & Technical Evaluation'
          )}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {t(
            'Registra el daño de tu equipo para que nuestros técnicos lo evalúen a profundidad, te envíen los pasos exactos y el precio final antes de coordinar la entrega.',
            'Submit your device issue so our technicians can evaluate it in depth, send you the exact steps and final repair price before arranging delivery.'
          )}
        </p>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {t('Verificando tu sesión...', 'Verifying your session...')}
        </div>
      ) : !isVerifiedUser ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff sm:p-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-2xl font-black text-slate-950">
            {t(
              'Inicia sesión con tu correo verificado para crear una orden',
              'Sign in with your verified email to create an order'
            )}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {t(
              'Por seguridad, todas las órdenes deben pertenecer a un perfil real con correo electrónico verificado.',
              'For security, all repair orders must belong to a real profile with a verified email address.'
            )}
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              href="/?portal=client&next=%2Fdiagnose"
              className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
            >
              {t('Iniciar Sesión / Crear Cuenta', 'Sign In / Create Account')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              {t('Cargando formulario...', 'Loading request wizard...')}
            </div>
          }
        >
          <DeviceCaptureWizard />
        </Suspense>
      )}
    </div>
  );
}

'use client';

import React from 'react';
import Link from 'next/link';
import { KeyRound, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';

/**
 * Los enlaces de confirmación por correo fueron reemplazados por el sistema de
 * PIN de verificación de 6 dígitos directo en la pantalla de registro.
 */
export default function VerifyEmailPage() {
  const { t } = useLanguage();

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md items-center justify-center py-8">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-kickoff sm:p-9">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
          <KeyRound className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-950">
          {t('Verificación por PIN de 6 Dígitos', '6-Digit PIN Verification')}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {t(
            'La confirmación por enlace fue reemplazada. Ahora recibirás un PIN de 6 dígitos en tu correo electrónico para ingresarlo directamente al crear tu cuenta.',
            'Email link confirmation has been replaced. You will now receive a 6-digit PIN in your inbox to enter directly while creating your account.'
          )}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
        >
          {t('Ir a Iniciar Sesión / Registro', 'Go to Sign In / Register')}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

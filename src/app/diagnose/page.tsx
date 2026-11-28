'use client';

import React, { Suspense } from 'react';
import { Sparkles } from 'lucide-react';
import DeviceCaptureWizard from '@/components/DeviceCaptureWizard';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';

export default function DiagnosePage() {
  const { user, loading } = useAuth();
  const { t } = useLanguage();

  const isGuestVisitor = !loading && (!user || user.authProvider === 'anonymous');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-extrabold uppercase tracking-widest text-snap-green-dark">
            {t('Cotización y Evaluación UniversSolder', 'UniversSolder Quote & Evaluation')}
          </p>
          {isGuestVisitor && (
            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[11px] font-extrabold text-snap-green-deep">
              <Sparkles className="h-3 w-3" />
              {t('Cotización sin cuenta previa', 'No upfront account required')}
            </span>
          )}
        </div>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          {t(
            'Cotizar Reparación y Evaluación Técnica',
            'Repair Quote & Technical Evaluation'
          )}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isGuestVisitor
            ? t(
                'Selecciona tu producto, toma o sube fotos del daño y recibe tu cotización técnica. Solo te pediremos crear tu cuenta si aceptas la cotización para elegir la forma de entrega.',
                'Select your product, take or upload damage photos, and receive your technical quote. You only need to create an account if you accept the quote to choose your delivery method.'
              )
            : t(
                'Registra el daño de tu equipo para que nuestros técnicos lo evalúen a profundidad, te envíen los pasos exactos y el precio final antes de coordinar la entrega.',
                'Submit your device issue so our technicians can evaluate it in depth, send you the exact steps and final repair price before arranging delivery.'
              )}
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {t('Cargando formulario...', 'Loading request wizard...')}
          </div>
        }
      >
        <DeviceCaptureWizard />
      </Suspense>
    </div>
  );
}

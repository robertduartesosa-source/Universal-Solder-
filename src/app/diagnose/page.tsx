'use client';

import React, { Suspense } from 'react';
import DeviceCaptureWizard from '@/components/DeviceCaptureWizard';
import { useLanguage } from '@/components/LanguageProvider';

export default function DiagnosePage() {
  const { t } = useLanguage();

  return (
    <div className="mx-auto max-w-4xl space-y-4 md:space-y-6">
      <div className="no-print hidden md:block">
        <h1 className="text-3xl font-black tracking-tight text-slate-950">
          {t('Cotizar Reparación', 'Repair Quote')}
        </h1>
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

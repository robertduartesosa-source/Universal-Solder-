'use client';

import React, { useState } from 'react';
import {
  Activity,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cpu,
  Layers,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { localizeDiagnosticForDisplay } from '@/lib/repair-plan';
import { useLanguage } from './LanguageProvider';
import type { DeviceCategory, DiagnosticResult } from '@/types/snapfix';

interface RepairPlanShowcaseProps {
  diagnostic: DiagnosticResult;
  deviceLabel?: string;
  device?: { category: DeviceCategory; brand: string; model: string };
  showTrustStrip?: boolean;
}

export default function RepairPlanShowcase({
  diagnostic,
  deviceLabel,
  device,
  showTrustStrip = true,
}: RepairPlanShowcaseProps) {
  const { locale, t } = useLanguage();
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const localized = localizeDiagnosticForDisplay(diagnostic, locale, device);
  const steps = localized.repairPlan;

  const severityMeta =
    diagnostic.severity === 'CRITICAL'
      ? {
          label: t('Severidad Crítica', 'Critical Severity'),
          className: 'border-red-200 bg-red-50 text-red-700',
        }
      : diagnostic.severity === 'HIGH'
        ? {
            label: t('Severidad Alta', 'High Severity'),
            className: 'border-amber-200 bg-amber-50 text-amber-800',
          }
        : diagnostic.severity === 'MEDIUM'
          ? {
              label: t('Severidad Media', 'Medium Severity'),
              className: 'border-snap-green-border bg-snap-green-soft text-snap-green-deep',
            }
          : {
              label: t('Severidad Baja', 'Low Severity'),
              className: 'border-snap-green-border bg-snap-green-soft text-snap-green-deep',
            };

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-kickoff">
      {/* 1. ENCABEZADO DEL DIAGNÓSTICO */}
      <div className="relative border-b border-slate-200 bg-slate-50/70 p-5 sm:p-6">
        <span
          aria-hidden="true"
          className="absolute inset-y-5 left-0 w-1 rounded-r-full bg-snap-green"
        />

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
              <Activity className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-snap-green-dark">
                {t('Plan de Reparación · Falla Identificada', 'Repair Plan · Identified Issue')}
              </p>
              {deviceLabel && (
                <p className="mt-0.5 text-xs font-semibold text-slate-500">{deviceLabel}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-extrabold ${severityMeta.className}`}
            >
              {severityMeta.label}
            </span>
            {diagnostic.microsolderingLikely && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-700">
                <Cpu className="h-3.5 w-3.5 text-snap-green-dark" />
                {t('Microsoldadura', 'Microsoldering')}
              </span>
            )}
          </div>
        </div>

        <h3 className="mt-4 text-lg font-black leading-snug tracking-tight text-slate-950 sm:text-xl">
          {localized.suspectedFault}
        </h3>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            {t('Evaluación y alcance del servicio', 'Assessment & Service Scope')}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {localized.technicalSummary}
          </p>
        </div>

        {diagnostic.technicianNotes && (
          <div className="mt-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-snap-green-deep">
              <Wrench className="h-3.5 w-3.5" />
              {t('Nota del Técnico en Taller', 'Workshop Technician Note')}
            </p>
            <p className="mt-1 text-sm font-semibold leading-relaxed text-slate-800">
              {diagnostic.technicianNotes}
            </p>
          </div>
        )}
      </div>

      {/* 2. LO QUE SE LE HARÁ AL DISPOSITIVO (CUADRO DESPLEGABLE) */}
      <div className="space-y-6 p-5 sm:p-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <button
            type="button"
            aria-expanded={stepsExpanded}
            onClick={() => setStepsExpanded((prev) => !prev)}
            className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition hover:bg-slate-100"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                <ClipboardList className="h-4 w-4" />
              </span>
              <div>
                <h4 className="text-sm font-extrabold text-slate-950 sm:text-base">
                  {t('Lo que se le hará a tu dispositivo', 'What will be done to your device')}
                </h4>
                <p className="text-xs text-slate-500">
                  {t(
                    'Proceso técnico paso a paso que realizará nuestro taller.',
                    'Step-by-step technical procedure performed in our workshop.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full border border-snap-green-border bg-snap-green-soft px-3 py-1 text-[11px] font-extrabold text-snap-green-deep">
                {steps.length} {t('pasos incluidos', 'steps included')}
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
                {stepsExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </div>
          </button>

          {stepsExpanded && (
            <div className="border-t border-slate-200 bg-white p-4">
              <ol className="relative space-y-3">
                <span
                  aria-hidden="true"
                  className="absolute bottom-6 left-[19px] top-6 w-px bg-slate-200"
                />
                {steps.map((step, index) => {
                  const stepNumber = String(index + 1).padStart(2, '0');
                  const isFinalQa = index === steps.length - 1;
                  return (
                    <li key={index} className="relative flex items-start gap-3.5">
                      <span className="relative z-10 inline-flex shrink-0 rounded-2xl bg-white">
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-2xl border font-mono text-xs font-black ${
                            isFinalQa
                              ? 'border-snap-green bg-snap-green text-slate-950'
                              : 'border-snap-green-border bg-snap-green-soft text-snap-green-dark'
                          }`}
                        >
                          {isFinalQa ? <CheckCircle2 className="h-4 w-4" /> : stepNumber}
                        </span>
                      </span>

                      <div className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 transition hover:border-snap-green-border">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-extrabold text-slate-950">{step.title}</p>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            {isFinalQa
                              ? t('Control QA', 'QA Check')
                              : `${t('Paso', 'Step')} ${index + 1}`}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                          {step.detail}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>

        {/* 3. PIEZAS, REPUESTOS Y MATERIALES CONTEMPLADOS */}
        {localized.requiredParts.length > 0 && (
          <div className="border-t border-slate-100 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <Layers className="h-4 w-4" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-950 sm:text-base">
                    {t('Piezas y materiales contemplados', 'Estimated parts & materials')}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {t(
                      'Repuestos e insumos previstos para restaurar tu equipo.',
                      'Planned replacement parts and consumables to restore your device.'
                    )}
                  </p>
                </div>
              </div>

              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-600">
                {localized.requiredParts.length}{' '}
                {localized.requiredParts.length === 1
                  ? t('artículo', 'item')
                  : t('artículos', 'items')}
              </span>
            </div>

            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {localized.requiredParts.map((part, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 transition hover:border-snap-green-border"
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                    <Wrench className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {t('Componente', 'Component')} {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2 py-0.5 text-[10px] font-extrabold text-snap-green-deep">
                        <CheckCircle2 className="h-3 w-3" />
                        {t('Contemplado', 'Planned')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold leading-snug text-slate-950 sm:text-[13px]">
                      {part}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 4. BARRA DE CONFIANZA Y TRANSPARENCIA */}
      {showTrustStrip && (
        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-snap-green-dark" />
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  {t('Sin cargos sorpresa', 'No surprise charges')}
                </p>
                <p className="text-[11px] leading-snug text-slate-500">
                  {t(
                    'Aprobación final tuya tras inspección en banco.',
                    'Your final approval is required after bench check.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-snap-green-dark" />
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  {t('Control de calidad QA', 'Full QA inspection')}
                </p>
                <p className="text-[11px] leading-snug text-slate-500">
                  {t(
                    'Probamos cada función antes de entregar tu equipo.',
                    'Every key function is tested before return.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-snap-green-dark" />
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  {t('Garantía UniversSolder', 'UniversSolder Warranty')}
                </p>
                <p className="text-[11px] leading-snug text-slate-500">
                  {t(
                    'Respaldo técnico certificado en tu reparación.',
                    'Certified workshop coverage on your repair.'
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

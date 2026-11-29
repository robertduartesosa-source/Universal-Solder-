'use client';

import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ShieldCheck } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

function buildScallopedSealPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  teeth = 24
): string {
  const pts: string[] = [];
  const total = teeth * 2;
  for (let i = 0; i < total; i++) {
    const angle = (i * Math.PI) / teeth - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${pts.join(' ')}Z`;
}

const SEAL_ROSETTE_PATH = buildScallopedSealPath(64, 64, 60, 54.5, 24);

function WarrantySealMedallionSvg({
  locale,
  arcId,
}: {
  locale: 'es' | 'en';
  arcId: string;
}) {
  return (
    <svg
      viewBox="0 0 128 128"
      className="h-full w-full drop-shadow-sm"
      role="img"
      aria-label={
        locale === 'en' ? 'UniversSolder 90-Day Warranty' : '90 Días de Garantía UniversSolder'
      }
    >
      <defs>
        <path id={arcId} d="M 27 64 A 37 37 0 0 1 101 64" />
      </defs>

      <path d={SEAL_ROSETTE_PATH} fill="#00D64F" />
      <circle cx="64" cy="64" r="51" fill="#090D16" />
      <circle
        cx="64"
        cy="64"
        r="46.5"
        fill="none"
        stroke="#00D64F"
        strokeWidth="1.25"
        strokeDasharray="3 2.5"
        opacity="0.8"
      />
      <text fill="#FFFFFF" fontSize="6.8" fontWeight="800" letterSpacing="1.2">
        <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
          {locale === 'en' ? '★ OFFICIAL WARRANTY ★' : '★ GARANTÍA OFICIAL ★'}
        </textPath>
      </text>
      <text
        x="64"
        y="71"
        textAnchor="middle"
        fill="#00D64F"
        fontSize="35"
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        90
      </text>
      <text
        x="64"
        y="85"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="10"
        fontWeight="900"
        letterSpacing="2.2"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {locale === 'en' ? 'DAYS' : 'DÍAS'}
      </text>
      <text
        x="64"
        y="99"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="6.4"
        fontWeight="800"
        letterSpacing="1.2"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        UNIVERSSOLDER
      </text>
    </svg>
  );
}

/**
 * Sello oficial de 90 Días de Garantía UniversSolder para la página de inicio.
 * - En PC (>= 768px): muestra el banner completo equilibrado original.
 * - En teléfono (< 768px): tarjeta compacta desplegable estilo app nativa.
 */
export default function WarrantySeal90Days() {
  const { locale, t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const highlights = [
    t('Piezas y Mano de Obra', 'Parts & Labor'),
    t('Código Verificable', 'Verifiable Code'),
    t('Respaldo Oficial', 'Official Coverage'),
  ];

  return (
    <>
      {/* Versión compacta desplegable EXCLUSIVA para teléfono (< 768px) */}
      <div
        aria-label={t('Sello de 90 días de garantía', '90-Day Warranty Seal')}
        className="mt-3 rounded-2xl border border-snap-green-border bg-slate-50 p-3 md:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-14 w-14 shrink-0">
              <WarrantySealMedallionSvg locale={locale} arcId="warrantyTopArcMobile" />
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                <ShieldCheck className="h-3 w-3" />
                {t('Garantía Certificada', 'Certified Warranty')}
              </span>
              <p className="truncate text-base font-black tracking-tight text-slate-950">
                {t('90 Días de Garantía', '90-Day Warranty')}
              </p>
            </div>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${mobileOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {mobileOpen && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-3">
            {highlights.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                {item}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Versión completa de escritorio (>= 768px — 100% intacta en PC) */}
      <div
        aria-label={t('Sello de 90 días de garantía', '90-Day Warranty Seal')}
        className="mt-4 hidden items-center justify-between gap-4 rounded-3xl border border-snap-green-border bg-slate-50 px-7 py-5 text-left md:flex"
      >
        <div className="flex items-center gap-4">
          <div className="relative h-[104px] w-[104px] shrink-0">
            <WarrantySealMedallionSvg locale={locale} arcId="warrantyTopArc" />
          </div>

          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-snap-green-dark">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('Garantía Certificada', 'Certified Warranty')}
            </span>
            <h3 className="mt-1.5 text-2xl font-black tracking-tight text-slate-950">
              {t('90 Días de Garantía', '90-Day Warranty')}
            </h3>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {highlights.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border border-snap-green-border bg-slate-950 px-4 py-3 text-center">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
            {t('Cobertura', 'Coverage')}
          </span>
          <span className="mt-0.5 text-2xl font-black leading-none text-snap-green">
            90d
          </span>
          <span className="mt-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
            {t('Garantizado', 'Guaranteed')}
          </span>
        </div>
      </div>
    </>
  );
}

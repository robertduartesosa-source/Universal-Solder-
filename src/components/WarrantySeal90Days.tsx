'use client';

import React from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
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

/**
 * Sello oficial de 90 Días de Garantía UniversSolder para la página de inicio.
 * Adaptado a modo claro y modo oscuro con superficies 100% sólidas.
 */
export default function WarrantySeal90Days() {
  const { locale, t } = useLanguage();

  const highlights = [
    t('Piezas y Mano de Obra', 'Parts & Labor'),
    t('Código Verificable', 'Verifiable Code'),
    t('Respaldo Oficial', 'Official Coverage'),
  ];

  return (
    <div
      aria-label={t('Sello de 90 días de garantía', '90-Day Warranty Seal')}
      className="mt-4 flex flex-col items-center gap-4 rounded-3xl border border-snap-green-border bg-slate-50 px-5 py-5 text-center sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-5 sm:text-left"
    >
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        {/* Sello circular oficial 90 Días de Garantía */}
        <div className="relative h-24 w-24 shrink-0 sm:h-[104px] sm:w-[104px]">
          <svg
            viewBox="0 0 128 128"
            className="h-full w-full drop-shadow-sm"
            role="img"
            aria-label={t('90 Días de Garantía UniversSolder', 'UniversSolder 90-Day Warranty')}
          >
            <defs>
              <path id="warrantyTopArc" d="M 27 64 A 37 37 0 0 1 101 64" />
            </defs>

            {/* Borde dentado oficial */}
            <path d={SEAL_ROSETTE_PATH} fill="#00D64F" />

            {/* Medallón interior oscuro de alto contraste */}
            <circle cx="64" cy="64" r="51" fill="#090D16" />

            {/* Anillo interior de precisión */}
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

            {/* Texto arqueado superior */}
            <text
              fill="#FFFFFF"
              fontSize="6.8"
              fontWeight="800"
              letterSpacing="1.2"
            >
              <textPath href="#warrantyTopArc" startOffset="50%" textAnchor="middle">
                {locale === 'en' ? '★ OFFICIAL WARRANTY ★' : '★ GARANTÍA OFICIAL ★'}
              </textPath>
            </text>

            {/* Número central 90 */}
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

            {/* Subtítulo DÍAS / DAYS */}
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

            {/* Marca inferior */}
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
        </div>

        {/* Título principal y distintivos clave */}
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-snap-green-dark">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('Garantía Certificada', 'Certified Warranty')}
          </span>
          <h3 className="mt-1.5 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">
            {t('90 Días de Garantía', '90-Day Warranty')}
          </h3>
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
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

      {/* Placa de respaldo derecha (visible en escritorio para equilibrio visual) */}
      <div className="hidden shrink-0 flex-col items-center justify-center rounded-2xl border border-snap-green-border bg-slate-950 px-4 py-3 text-center md:flex">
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
  );
}

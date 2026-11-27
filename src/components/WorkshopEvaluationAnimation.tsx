'use client';

import React from 'react';
import { useLanguage } from './LanguageProvider';

interface WorkshopEvaluationAnimationProps {
  technicianName?: string;
  orderNumber?: string;
}

/**
 * Animación en estilo UniversSolder (muñequito verde #00D64F y Taller UniversSolder)
 * mostrando al técnico evaluando el dispositivo del cliente en el banco de diagnóstico.
 */
export default function WorkshopEvaluationAnimation({
  technicianName,
  orderNumber,
}: WorkshopEvaluationAnimationProps) {
  const { t } = useLanguage();

  return (
    <div className="anim-scene-enter overflow-hidden rounded-2xl border border-snap-green-border bg-slate-50">
      <svg
        viewBox="0 0 560 156"
        className="block h-36 w-full sm:h-44"
        role="img"
        aria-label={t(
          'Animación de técnico verde de UniversSolder evaluando un dispositivo en el taller',
          'Animated UniversSolder green technician evaluating a device at the workshop bench'
        )}
      >
        <defs>
          <linearGradient id="evalLabBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F172A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#00D64F" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="evalScanBeam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D64F" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#00D64F" stopOpacity="0.03" />
          </linearGradient>
        </defs>

        {/* Fondo del laboratorio UniversSolder */}
        <rect width="560" height="156" fill="url(#evalLabBg)" />

        {/* Letrero superior ampliado del Taller UniversSolder */}
        <g transform="translate(162, 10)">
          <rect
            x="0"
            y="0"
            width="236"
            height="22"
            rx="7"
            fill="#0F172A"
            stroke="#00D64F"
            strokeWidth="1.6"
          />
          <circle cx="15" cy="11" r="3" fill="#00D64F" className="anim-eval-pulse" />
          <text
            x="124"
            y="14.5"
            textAnchor="middle"
            fontSize="9.2"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            <tspan fill="#FFFFFF">Univers</tspan>
            <tspan fill="#00D64F">Solder</tspan>
            <tspan fill="#CBD5E1"> · {t('EVALUACIÓN', 'EVALUATION')}</tspan>
          </text>
        </g>

        {/* Estantería y tablero de herramientas de fondo (izquierda) */}
        <g opacity="0.45">
          <rect x="24" y="42" width="78" height="44" rx="6" fill="#0F172A" stroke="#334155" strokeWidth="1.4" />
          <line x1="34" y1="54" x2="92" y2="54" stroke="#475569" strokeWidth="1.4" />
          <line x1="34" y1="68" x2="92" y2="68" stroke="#475569" strokeWidth="1.4" />
          {/* Herramientas colgando */}
          <rect x="40" y="54" width="3.5" height="12" rx="1.5" fill="#00D64F" />
          <rect x="54" y="54" width="3.5" height="10" rx="1.5" fill="#94A3B8" />
          <rect x="68" y="54" width="4" height="11" rx="1.5" fill="#FFB500" />
          <rect x="81" y="54" width="3.5" height="9" rx="1.5" fill="#00D64F" />
        </g>

        {/* Piso del taller */}
        <rect x="0" y="126" width="560" height="30" fill="#1E293B" opacity="0.22" />
        <line x1="0" y1="126" x2="560" y2="126" stroke="#00D64F" strokeWidth="1.8" opacity="0.4" />

        {/* ==================== MUÑEQUITO VERDE TÉCNICO SNAPFIX (INCLINADO CON LUPA AL OJO) ==================== */}
        <g transform="translate(130, 18)">
          {/* Sombra bajo el muñequito junto a la mesa */}
          <ellipse cx="66" cy="110" rx="18" ry="4" fill="#00D64F" opacity="0.22" />

          {/* Piernas firmes bien pegadas al borde del banco técnico */}
          <line x1="60" y1="82" x2="54" y2="108" stroke="#16A34A" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="55.5" cy="109" rx="4.5" ry="2.5" fill="#15803D" />
          <line x1="69" y1="82" x2="73" y2="108" stroke="#00D64F" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="74.5" cy="109" rx="4.5" ry="2.5" fill="#16A34A" />

          {/* Burbuja de duda "?" que aparece justo cuando levanta la vista pensativo */}
          <g className="anim-eval-question" aria-hidden="true">
            <circle cx="59" cy="25" r="2.1" fill="#00D64F" />
            <circle cx="53.5" cy="19" r="3" fill="#00D64F" />
            <rect
              x="33"
              y="-3"
              width="24"
              height="22"
              rx="9"
              fill="#0F172A"
              stroke="#00D64F"
              strokeWidth="1.8"
            />
            <text
              x="45"
              y="12.5"
              textAnchor="middle"
              fill="#FFB500"
              fontSize="13.5"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              ?
            </text>
          </g>

          {/* Torso y cabeza inclinados hacia la mesa con la lupa pegada al ojo */}
          <g transform="rotate(24 66 82)">
            <g className="anim-eval-lean">
              {/* Brazo trasero apoyándose hacia el borde de la mesa */}
              <path
                d="M61 60 L72 72 L84 74"
                fill="none"
                stroke="#16A34A"
                strokeWidth="4.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Torso verde SnapFix */}
              <rect x="55.5" y="52" width="21" height="33" rx="9" fill="#00D64F" />
              <rect x="58.5" y="56" width="4.5" height="17" rx="2.2" fill="#86EFAC" opacity="0.55" />
              {/* Insignia técnica en el pecho */}
              <circle cx="69.5" cy="64" r="3" fill="#0F172A" />
              <circle cx="69.5" cy="64" r="1.4" fill="#FFB500" />

              {/* Cabeza + lupa que levantan la vista al cuestionarse algo y regresan a la mesa */}
              <g className="anim-eval-head">
                {/* Cabeza redonda del muñequito verde mirando hacia el dispositivo */}
                <circle cx="66" cy="40" r="11.5" fill="#00D64F" />
                {/* Ojo concentrado mirando directamente a través de la lupa */}
                <circle cx="72.5" cy="40.5" r="2.2" fill="#052E16" />
                <circle cx="73.2" cy="39.8" r="0.65" fill="#FFFFFF" opacity="0.85" />
                {/* Sonrisa concentrada */}
                <path
                  d="M69.5 45.5 Q72.2 47.2 74.8 45.3"
                  fill="none"
                  stroke="#052E16"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />

                {/* Lupa pegada directamente al ojo mirando hacia la mesa */}
                <g>
                  {/* Mango de la lupa bajando a la mano */}
                  <line
                    x1="75"
                    y1="48"
                    x2="73"
                    y2="58"
                    stroke="#CBD5E1"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  {/* Aro y lente pegado al ojo */}
                  <circle
                    cx="76"
                    cy="40.8"
                    r="7.4"
                    fill="#86EFAC"
                    fillOpacity="0.22"
                    stroke="#00D64F"
                    strokeWidth="2.3"
                  />
                  <circle
                    cx="76"
                    cy="40.8"
                    r="8.4"
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth="0.9"
                    opacity="0.55"
                  />
                  {/* Reflejo del lente */}
                  <path
                    d="M73 37.2 Q76 35.4 79.2 37.4"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.4"
                    opacity="0.85"
                    strokeLinecap="round"
                  />
                  {/* Pequeño haz visual sutil desde la lupa hacia el dispositivo (se atenúa al levantar la vista) */}
                  <line
                    x1="84"
                    y1="42"
                    x2="104"
                    y2="46"
                    stroke="#00D64F"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                    strokeLinecap="round"
                    className="anim-eval-sightline"
                  />
                </g>

                {/* Brazo delantero doblado sosteniendo la lupa pegada al ojo */}
                <path
                  d="M69 58 L81 63 L74 56"
                  fill="none"
                  stroke="#00D64F"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Manita sujetando el mango de la lupa */}
                <circle cx="73.5" cy="56" r="2.7" fill="#00D64F" />
              </g>
            </g>
          </g>
        </g>

        {/* ==================== BANCO TÉCNICO + DISPOSITIVO EN EVALUACIÓN ==================== */}
        <g transform="translate(208, 54)">
          {/* Estructura del banco técnico */}
          <rect x="0" y="42" width="166" height="12" rx="4" fill="#0F172A" stroke="#334155" strokeWidth="1.6" />
          <rect x="8" y="54" width="10" height="22" rx="2" fill="#1E293B" />
          <rect x="148" y="54" width="10" height="22" rx="2" fill="#1E293B" />
          {/* Tapete antiestático verde sobre la mesa */}
          <rect x="14" y="38" width="138" height="5" rx="2" fill="#00D64F" opacity="0.7" />

          {/* Dispositivo del cliente sobre el tapete */}
          <rect
            x="40"
            y="18"
            width="86"
            height="20"
            rx="4"
            fill="#0F172A"
            stroke="#00D64F"
            strokeWidth="1.6"
          />
          {/* Circuito / pantalla interna del equipo */}
          <rect x="47" y="23" width="44" height="10" rx="2" fill="#1E293B" stroke="#334155" strokeWidth="1" />
          <rect x="52" y="26" width="12" height="4" rx="1" fill="#00D64F" opacity="0.7" />
          <rect x="68" y="26" width="16" height="4" rx="1" fill="#38BDF8" opacity="0.65" />
          <circle cx="106" cy="28" r="4" fill="#FFB500" opacity="0.85" />
          <circle cx="117" cy="28" r="2.2" fill="#00D64F" className="anim-eval-pulse" />

          {/* Haz de escaneo diagnóstico moviéndose sobre el dispositivo */}
          <g className="anim-eval-scan">
            <polygon points="44,4 58,4 62,38 40,38" fill="url(#evalScanBeam)" />
            <line x1="51" y1="4" x2="51" y2="38" stroke="#00D64F" strokeWidth="1.8" />
          </g>

          {/* Chispas / indicadores sutiles de análisis técnico */}
          <circle cx="34" cy="14" r="2.2" fill="#FFB500" className="anim-eval-spark-1" />
          <circle cx="132" cy="12" r="2.4" fill="#00D64F" className="anim-eval-spark-2" />
          <polygon
            points="138,24 135,30 138,30 136,35 142,28 139,28"
            fill="#FFB500"
            className="anim-eval-spark-1"
          />
        </g>

        {/* ==================== MONITOR DE DIAGNÓSTICO DEL TALLER (DERECHA) ==================== */}
        <g transform="translate(404, 42)">
          {/* Pantalla del monitor */}
          <rect
            x="0"
            y="0"
            width="126"
            height="68"
            rx="8"
            fill="#0F172A"
            stroke="#334155"
            strokeWidth="1.8"
          />
          {/* Barra superior de la pantalla */}
          <rect x="6" y="6" width="114" height="11" rx="3" fill="#1E293B" />
          <circle cx="13" cy="11.5" r="2" fill="#00D64F" />
          <circle cx="20" cy="11.5" r="2" fill="#FFB500" />
          <text
            x="72"
            y="14"
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="6.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            {orderNumber || 'UniversSolder'}
          </text>

          {/* Osciloscopio / onda verde de evaluación en vivo */}
          <rect x="8" y="21" width="110" height="24" rx="4" fill="#05080F" stroke="#1E293B" />
          <path
            d="M12 33 L26 33 L32 25 L38 40 L45 27 L52 36 L60 33 L74 33 L80 24 L86 41 L93 29 L100 33 L114 33"
            fill="none"
            stroke="#00D64F"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="160"
            className="anim-eval-wave"
          />

          {/* Barras de progreso de chequeo */}
          <rect x="10" y="51" width="32" height="5" rx="2.5" fill="#00D64F" opacity="0.85" />
          <rect x="47" y="51" width="28" height="5" rx="2.5" fill="#00D64F" opacity="0.5" className="anim-eval-pulse" />
          <rect x="80" y="51" width="36" height="5" rx="2.5" fill="#1E293B" />

          {/* Base del monitor */}
          <rect x="55" y="68" width="16" height="12" rx="2" fill="#334155" />
          <rect x="38" y="79" width="50" height="5" rx="2.5" fill="#475569" />

          {/* Onda verde pulsante debajo */}
          <ellipse
            cx="63"
            cy="88"
            rx="24"
            ry="4.5"
            fill="none"
            stroke="#00D64F"
            strokeWidth="1.6"
            className="anim-ripple"
          />
        </g>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-snap-green-border/60 px-4 py-2.5 text-[11px] font-bold text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-snap-green animate-pulse" />
          {technicianName
            ? t(
                `En evaluación directa por ${technicianName} · Definiendo pasos y precio final`,
                `Under direct evaluation by ${technicianName} · Defining repair steps and final price`
              )
            : t(
                'Tu dispositivo está siendo evaluado por nuestros técnicos · Resultado en breve',
                'Your device is being evaluated by our technicians · Results coming shortly'
              )}
        </span>
        <span className="font-mono text-snap-green-dark">
          {t('EN EVALUACIÓN', 'EVALUATING')}
        </span>
      </div>
    </div>
  );
}

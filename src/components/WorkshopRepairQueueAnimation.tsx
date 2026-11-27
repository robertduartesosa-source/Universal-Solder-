'use client';

import React from 'react';
import { useLanguage } from './LanguageProvider';

interface WorkshopRepairQueueAnimationProps {
  technicianName?: string;
  orderNumber?: string;
  mode?: 'queue' | 'working' | 'qa';
}

/**
 * Animación en estilo UniversSolder mostrando al muñequito verde (#00D64F) en el taller:
 * - mode="queue"   (Paso 3): Orden en cola de reparación (en espera)
 * - mode="working" (Paso 4): Estamos trabajando activamente en su dispositivo (banco técnico + osciloscopio)
 * - mode="qa"      (Paso 5): Reparación completada / Pruebas de calidad (escaneo QA + checklist 100%)
 */
export default function WorkshopRepairQueueAnimation({
  technicianName,
  orderNumber,
  mode = 'queue',
}: WorkshopRepairQueueAnimationProps) {
  const { t } = useLanguage();
  const isWorking = mode === 'working';
  const isQa = mode === 'qa';

  return (
    <div
      key={`workshop-anim-${mode}`}
      className="anim-scene-enter overflow-hidden rounded-2xl border border-snap-green-border bg-slate-50"
    >
      <svg
        viewBox="0 0 560 156"
        className="block h-36 w-full sm:h-44"
        role="img"
        aria-label={
          isQa
            ? t(
                'Animación de técnico verde de UniversSolder realizando pruebas de calidad QA en el dispositivo reparado',
                'Animated UniversSolder green technician running quality assurance QA tests on the repaired device'
              )
            : isWorking
              ? t(
                  'Animación de técnico verde de UniversSolder reparando activamente el dispositivo en el banco técnico',
                  'Animated UniversSolder green technician actively repairing the device at the technical workbench'
                )
              : t(
                  'Animación de técnico verde de UniversSolder trabajando en el taller con la orden en cola de reparación',
                  'Animated UniversSolder green technician working in the workshop while your order is in the repair queue'
                )
        }
      >
        <defs>
          <linearGradient id="workLabBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F172A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#00D64F" stopOpacity="0.06" />
          </linearGradient>
          <radialGradient id="workBenchGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00D64F" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#00D64F" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Fondo del laboratorio UniversSolder */}
        <rect width="560" height="156" fill="url(#workLabBg)" />

        {/* Letrero superior ampliado del Taller UniversSolder */}
        <g transform="translate(156, 10)">
          <rect
            x="0"
            y="0"
            width="248"
            height="22"
            rx="7"
            fill="#0F172A"
            stroke="#00D64F"
            strokeWidth="1.6"
          />
          <circle cx="15" cy="11" r="3" fill="#00D64F" className="anim-eval-pulse" />
          <text
            x="130"
            y="14.5"
            textAnchor="middle"
            fontSize="9"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            <tspan fill="#FFFFFF">Univers</tspan>
            <tspan fill="#00D64F">Solder</tspan>
            <tspan fill="#CBD5E1">
              {' · '}
              {isQa
                ? t('PRUEBA QA', 'QA TESTING')
                : isWorking
                  ? t('EN REPARACIÓN', 'IN REPAIR')
                  : t('EN TALLER', 'IN WORKSHOP')}
            </tspan>
          </text>
        </g>

        {/* Panel izquierdo dinámico según etapa (Cola / Osciloscopio activo / Sello QA 100%) */}
        {isQa ? (
          <g transform="translate(20, 38)">
            <rect
              x="0"
              y="0"
              width="86"
              height="82"
              rx="8"
              fill="#0F172A"
              stroke="#00D64F"
              strokeWidth="1.5"
            />
            {/* Escudo QA verde pulsante */}
            <circle cx="43" cy="30" r="18" fill="#00D64F" opacity="0.16" className="anim-eval-pulse" />
            <path
              d="M43 14 L56 19.5 V31 C56 39.5 50.2 45.8 43 48.5 C35.8 45.8 30 39.5 30 31 V19.5 Z"
              fill="#00D64F"
              stroke="#86EFAC"
              strokeWidth="1.2"
            />
            <path
              d="M37.5 31 L41.5 35 L49.5 26.5"
              fill="none"
              stroke="#020617"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text
              x="43"
              y="62"
              textAnchor="middle"
              fill="#00D64F"
              fontSize="8.2"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              {t('CALIDAD QA', 'QA CHECK')}
            </text>
            <text
              x="43"
              y="73"
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="6.6"
              fontWeight="700"
              fontFamily="monospace"
            >
              100% VERIFIED
            </text>
          </g>
        ) : isWorking ? (
          <g transform="translate(20, 38)">
            {/* Tablero de herramientas de precisión */}
            <rect x="0" y="0" width="84" height="36" rx="6" fill="#0F172A" stroke="#334155" strokeWidth="1.4" />
            <line x1="10" y1="11" x2="74" y2="11" stroke="#475569" strokeWidth="1.4" />
            <rect x="16" y="11" width="3.5" height="14" rx="1.5" fill="#00D64F" />
            <rect x="30" y="11" width="3.5" height="12" rx="1.5" fill="#38BDF8" />
            <rect x="44" y="11" width="4" height="15" rx="1.5" fill="#FFB500" />
            <rect x="60" y="11" width="3.5" height="11" rx="1.5" fill="#00D64F" />
            {/* Estación digital / osciloscopio con señal viva */}
            <rect x="0" y="44" width="84" height="38" rx="6" fill="#0F172A" stroke="#00D64F" strokeWidth="1.3" />
            <rect x="6" y="50" width="52" height="22" rx="3" fill="#05080F" stroke="#1E293B" />
            <path
              d="M9 61 L16 61 L20 54 L24 67 L29 56 L34 64 L39 61 L46 61 L50 56 L55 61"
              fill="none"
              stroke="#00D64F"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="60 12"
              className="anim-eval-wave"
            />
            <circle cx="70" cy="56" r="3" fill="#00D64F" className="anim-eval-pulse" />
            <circle cx="70" cy="66" r="3" fill="#FFB500" />
          </g>
        ) : (
          <g opacity="0.55">
            <rect x="22" y="38" width="80" height="40" rx="6" fill="#0F172A" stroke="#334155" strokeWidth="1.4" />
            <line x1="32" y1="50" x2="92" y2="50" stroke="#475569" strokeWidth="1.4" />
            <line x1="32" y1="64" x2="92" y2="64" stroke="#475569" strokeWidth="1.4" />
            {/* Herramientas colgando */}
            <rect x="38" y="50" width="3.5" height="12" rx="1.5" fill="#00D64F" />
            <rect x="52" y="50" width="3.5" height="10" rx="1.5" fill="#94A3B8" />
            <rect x="66" y="50" width="4" height="11" rx="1.5" fill="#FFB500" />
            <rect x="80" y="50" width="3.5" height="9" rx="1.5" fill="#00D64F" />

            {/* Estante de cola de equipos en espera */}
            <rect x="22" y="86" width="80" height="36" rx="5" fill="#0F172A" stroke="#334155" strokeWidth="1.3" />
            <rect x="29" y="93" width="46" height="8" rx="2.5" fill="#1E293B" stroke="#00D64F" strokeWidth="1" />
            <circle cx="86" cy="97" r="2.2" fill="#00D64F" className="anim-eval-pulse" />
            <rect x="29" y="106" width="46" height="8" rx="2.5" fill="#1E293B" stroke="#475569" strokeWidth="1" />
            <circle cx="86" cy="110" r="2.2" fill="#FFB500" />
          </g>
        )}

        {/* Piso del taller */}
        <rect x="0" y="126" width="560" height="30" fill="#1E293B" opacity="0.22" />
        <line x1="0" y1="126" x2="560" y2="126" stroke="#00D64F" strokeWidth="1.8" opacity="0.4" />

        {/* ==================== MUÑEQUITO VERDE TRABAJANDO EN EL TALLER ==================== */}
        <g transform="translate(130, 18)">
          {/* Sombra bajo el muñequito junto a la mesa */}
          <ellipse cx="66" cy="110" rx="18" ry="4" fill="#00D64F" opacity="0.22" />

          {/* Piernas firmes junto al banco técnico */}
          <line x1="60" y1="82" x2="54" y2="108" stroke="#16A34A" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="55.5" cy="109" rx="4.5" ry="2.5" fill="#15803D" />
          <line x1="69" y1="82" x2="73" y2="108" stroke="#00D64F" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="74.5" cy="109" rx="4.5" ry="2.5" fill="#16A34A" />

          {/* Torso, cabeza y brazo trabajando activamente sobre el banco */}
          <g transform="rotate(18 66 82)">
            <g className="anim-work-body">
              {/* Brazo trasero sujetando el equipo en el banco */}
              <path
                d="M62 60 L78 72 L94 74"
                fill="none"
                stroke="#16A34A"
                strokeWidth="4.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="94" cy="74" r="2.5" fill="#16A34A" />

              {/* Torso verde SnapFix */}
              <rect x="55.5" y="52" width="21" height="33" rx="9" fill="#00D64F" />
              <rect x="58.5" y="56" width="4.5" height="17" rx="2.2" fill="#86EFAC" opacity="0.55" />
              {/* Insignia técnica en el pecho */}
              <circle cx="69.5" cy="64" r="3" fill="#0F172A" />
              <circle cx="69.5" cy="64" r="1.4" fill="#FFB500" />

              {/* Cabeza del muñequito verde con visor técnico */}
              <g className="anim-work-head">
                <circle cx="66" cy="40" r="11.5" fill="#00D64F" />
                {/* Cinta y visor frontal del técnico */}
                <path
                  d="M55 36.5 Q66 33 77 36.5"
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <rect
                  x="69.5"
                  y="33.5"
                  width="8.5"
                  height="4.8"
                  rx="2.2"
                  fill="#0F172A"
                  stroke="#86EFAC"
                  strokeWidth="1"
                />
                {/* Ojo concentrado mirando la reparación */}
                <circle cx="72.5" cy="41.2" r="2.1" fill="#052E16" />
                <circle cx="73.1" cy="40.5" r="0.65" fill="#FFFFFF" opacity="0.85" />
                {/* Sonrisa enfocada */}
                <path
                  d="M69 45.8 Q72 47.6 74.6 45.5"
                  fill="none"
                  stroke="#052E16"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </g>

              {/* Brazo delantero moviendo destornillador / herramienta de precisión */}
              <g className="anim-work-arm">
                <path
                  d="M68 58 L82 64 L92 59"
                  fill="none"
                  stroke="#00D64F"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Manita sosteniendo herramienta */}
                <circle cx="92" cy="59" r="2.7" fill="#00D64F" />
                {/* Mango del destornillador (amarillo/oscuro SnapFix) */}
                <line
                  x1="90"
                  y1="56"
                  x2="97"
                  y2="63"
                  stroke="#FFB500"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
                {/* Punta metálica trabajando sobre el equipo */}
                <line
                  x1="97"
                  y1="63"
                  x2="106"
                  y2="71"
                  stroke="#CBD5E1"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </g>
            </g>
          </g>
        </g>

        {/* ==================== BANCO TÉCNICO + EQUIPO EN TRABAJO ==================== */}
        <g transform="translate(208, 54)">
          {/* Brillo sutil de trabajo activo sobre la mesa */}
          <ellipse cx="83" cy="24" rx="52" ry="20" fill="url(#workBenchGlow)" />

          {/* Estructura del banco técnico */}
          <rect x="0" y="42" width="166" height="12" rx="4" fill="#0F172A" stroke="#334155" strokeWidth="1.6" />
          <rect x="8" y="54" width="10" height="22" rx="2" fill="#1E293B" />
          <rect x="148" y="54" width="10" height="22" rx="2" fill="#1E293B" />
          {/* Tapete antiestático verde sobre la mesa */}
          <rect x="14" y="38" width="138" height="5" rx="2" fill="#00D64F" opacity="0.7" />

          {/* Bandeja magnética pequeña de tornillos a la izquierda */}
          <rect x="18" y="31" width="18" height="7" rx="2" fill="#1E293B" stroke="#475569" strokeWidth="1" />
          <circle cx="23" cy="34.5" r="1.1" fill="#CBD5E1" />
          <circle cx="27" cy="34.5" r="1.1" fill="#CBD5E1" />
          <circle cx="31" cy="34.5" r="1.1" fill="#00D64F" />

          {/* Dispositivo en el banco técnico: en QA aparece ensamblado y encendido con haz de escaneo */}
          {isQa ? (
            <g>
              <rect
                x="42"
                y="14"
                width="86"
                height="24"
                rx="5"
                fill="#0F172A"
                stroke="#00D64F"
                strokeWidth="2"
              />
              <rect x="48" y="18.5" width="74" height="15" rx="3" fill="#052E16" stroke="#00D64F" strokeWidth="1" />
              {/* Haz de verificación QA recorriendo la pantalla */}
              <rect
                x="50"
                y="19.5"
                width="16"
                height="13"
                rx="2"
                fill="#00D64F"
                opacity="0.45"
                className="anim-eval-scan"
              />
              {/* Palomita de aprobación en la pantalla del equipo */}
              <path
                d="M79 26 L83 29.5 L92 21.5"
                fill="none"
                stroke="#00D64F"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="115" cy="26" r="2.2" fill="#00D64F" className="anim-eval-pulse" />

              {/* Destellos de calidad aprobada */}
              <circle cx="52" cy="4" r="2.4" fill="#00D64F" className="anim-eval-spark-1" />
              <circle cx="85" cy="2" r="2.8" fill="#FFB500" className="anim-eval-spark-2" />
              <circle cx="118" cy="5" r="2.4" fill="#00D64F" className="anim-eval-spark-1" />
            </g>
          ) : (
            <g>
              <rect
                x="42"
                y="19"
                width="86"
                height="19"
                rx="4"
                fill="#0F172A"
                stroke="#00D64F"
                strokeWidth="1.6"
              />
              <rect x="49" y="23.5" width="44" height="10" rx="2" fill="#1E293B" stroke="#334155" strokeWidth="1" />
              <rect x="54" y="26.5" width="12" height="4" rx="1" fill="#00D64F" opacity="0.78" />
              <rect x="70" y="26.5" width="17" height="4" rx="1" fill="#38BDF8" opacity="0.7" />
              <circle cx="106" cy="28.5" r="3.8" fill="#FFB500" opacity="0.88" />
              <circle cx="117" cy="28.5" r="2.2" fill="#00D64F" className="anim-eval-pulse" />

              {/* Engranajes girando sobre el banco */}
              <g transform="translate(88, -1)">
                <g className="anim-work-gear-cw">
                  <circle cx="0" cy="0" r="7.5" fill="none" stroke="#00D64F" strokeWidth="2.2" strokeDasharray="3.2 2.4" />
                  <circle cx="0" cy="0" r="3.2" fill="#0F172A" stroke="#00D64F" strokeWidth="1.4" />
                </g>
              </g>
              <g transform="translate(103, 5)">
                <g className="anim-work-gear-ccw">
                  <circle cx="0" cy="0" r="5.2" fill="none" stroke="#FFB500" strokeWidth="1.8" strokeDasharray="2.5 2" />
                  <circle cx="0" cy="0" r="2.1" fill="#0F172A" stroke="#FFB500" strokeWidth="1.2" />
                </g>
              </g>

              {/* Chispas de trabajo en el punto de herramienta */}
              <circle cx="48" cy="11" r="2.2" fill="#FFB500" className="anim-eval-spark-1" />
              <circle cx="64" cy="7" r="2" fill="#00D64F" className="anim-eval-spark-2" />
              <polygon
                points="138,22 135,28 138,28 136,33 142,26 139,26"
                fill="#FFB500"
                className="anim-eval-spark-1"
              />
            </g>
          )}
        </g>

        {/* ==================== MONITOR DE ESTADO (DERECHA) ==================== */}
        <g transform="translate(404, 42)">
          <rect
            x="0"
            y="0"
            width="126"
            height="68"
            rx="8"
            fill="#0F172A"
            stroke={isQa ? '#00D64F' : '#334155'}
            strokeWidth="1.8"
          />
          {/* Barra superior */}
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

          {/* Pantalla según etapa */}
          <rect x="8" y="21" width="110" height="39" rx="4" fill="#05080F" stroke="#1E293B" />
          <text
            x="14"
            y="30"
            fill="#00D64F"
            fontSize="6.2"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            {isQa
              ? t('PRUEBA DE CALIDAD QA', 'QUALITY TESTING QA')
              : isWorking
                ? t('REPARACIÓN ACTIVA', 'ACTIVE REPAIR')
                : t('COLA DE REPARACIÓN', 'REPAIR QUEUE')}
          </text>

          {isQa ? (
            <g>
              {/* Checklist QA 3 pruebas aprobadas */}
              <path d="M14 37.5 L16 39.5 L19.5 35.8" fill="none" stroke="#00D64F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <text x="24" y="39.5" fill="#E2E8F0" fontSize="5.8" fontWeight="700" fontFamily="system-ui, sans-serif">
                {t('Encendido y Energía OK', 'Power & Charging OK')}
              </text>

              <path d="M14 46.5 L16 48.5 L19.5 44.8" fill="none" stroke="#00D64F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <text x="24" y="48.5" fill="#E2E8F0" fontSize="5.8" fontWeight="700" fontFamily="system-ui, sans-serif">
                {t('Pruebas Funcionales OK', 'Functional Tests OK')}
              </text>

              <path d="M14 55.5 L16 57.5 L19.5 53.8" fill="none" stroke="#00D64F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <text x="24" y="57.5" fill="#4ADE80" fontSize="5.8" fontWeight="900" fontFamily="system-ui, sans-serif">
                {t('Control de Calidad 100%', 'Quality Control 100%')}
              </text>
            </g>
          ) : (
            <g>
              {/* Fila 1 activa */}
              <circle cx="16" cy="38.5" r="2.2" fill="#00D64F" className="anim-eval-pulse" />
              <rect x="22" y="36" width="88" height="5" rx="2.5" fill="#1E293B" />
              <rect x="22" y="36" width={isWorking ? 78 : 66} height="5" rx="2.5" fill="#00D64F" className="anim-queue-bar" />

              {/* Fila 2 */}
              <circle cx="16" cy="48" r="2" fill={isWorking ? '#38BDF8' : '#FFB500'} />
              <rect x="22" y="45.8" width="88" height="4.4" rx="2.2" fill="#1E293B" />
              <rect x="22" y="45.8" width={isWorking ? 62 : 42} height="4.4" rx="2.2" fill={isWorking ? '#38BDF8' : '#FFB500'} opacity="0.78" />

              {/* Fila 3 */}
              <circle cx="16" cy="55.5" r="1.8" fill={isWorking ? '#00D64F' : '#64748B'} />
              <rect x="22" y="53.6" width="64" height="3.6" rx="1.8" fill="#1E293B" />
            </g>
          )}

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
          {isQa
            ? technicianName
              ? t(
                  `Reparación completada · ${technicianName} ejecutando pruebas finales de calidad (QA)`,
                  `Repair completed · ${technicianName} running final quality assurance (QA) tests`
                )
              : t(
                  'Reparación completada · Ejecutando pruebas finales de calidad (QA) antes de la entrega',
                  'Repair completed · Running final quality assurance (QA) tests before delivery'
                )
            : isWorking
              ? technicianName
                ? t(
                    `Estamos trabajando en su dispositivo · ${technicianName} en el banco técnico`,
                    `We are working on your device · ${technicianName} at the technical workbench`
                  )
                : t(
                    'Estamos trabajando en su dispositivo · Reparación activa en taller',
                    'We are working on your device · Active repair in workshop'
                  )
              : technicianName
                ? t(
                    `Su orden está en la cola de reparación · ${technicianName} trabajando en el taller`,
                    `Your order is in the repair queue · ${technicianName} working in the workshop`
                  )
                : t(
                    'Su orden está en la cola de reparación · Equipo en taller en espera de reparación',
                    'Your order is in the repair queue · Device at workshop awaiting repair'
                  )}
        </span>
        <span className="font-mono text-snap-green-dark">
          {isQa
            ? t('PRUEBA DE CALIDAD (QA)', 'QUALITY TESTING (QA)')
            : isWorking
              ? t('EN REPARACIÓN', 'IN REPAIR')
              : t('EN ESPERA DE REPARACIÓN', 'AWAITING REPAIR')}
        </span>
      </div>
    </div>
  );
}

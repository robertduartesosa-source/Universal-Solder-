'use client';

import React from 'react';
import { useLanguage } from './LanguageProvider';
import { DEFAULT_WORKSHOP_ADDRESS, formatWorkshopShortLocation } from '@/lib/ups';
import type { FulfillmentMethod, WorkshopAddress } from '@/types/snapfix';

interface FulfillmentSceneAnimationProps {
  method: FulfillmentMethod;
  workshopAddress?: WorkshopAddress;
  localPickupConfirmed?: boolean;
  /** Sub-fase de recogida/entrega local: coordinando, ida (Taller → Casa), regreso (Casa → Taller) o entrega final (Taller → Casa) */
  localPickupPhase?: 'coordinating' | 'outbound' | 'return' | 'delivery';
  /** Dirección del viaje UPS: hacia el taller (Paso 2) o de regreso al cliente (Paso 6) */
  upsPhase?: 'inbound' | 'delivery';
}

/**
 * Vehículo oficial de UniversSolder conducido por el muñequito verde (#00D64F) con el logo
 * de la compañía en la puerta. Soporta dirección hacia la derecha (hacia casa del cliente)
 * o hacia la izquierda (de regreso al taller con el dispositivo ya recogido).
 */
function UniversSolderServiceCar({
  facingLeft = false,
  carryingDevice = false,
}: {
  facingLeft?: boolean;
  carryingDevice?: boolean;
}) {
  return (
    <g className={facingLeft ? 'anim-car-to-workshop' : 'anim-car-to-home'}>
      <g className="anim-car-bounce">
        {/* Sombra bajo la furgoneta ampliada */}
        <ellipse cx="159" cy="117" rx="52" ry="4.5" fill="#020617" opacity="0.48" />

        {/* Carrocería ampliada para alojar con claridad el logo UniversSolder */}
        <g transform={facingLeft ? 'translate(318, 0) scale(-1, 1)' : undefined}>
          {/* Cono de luz frontal */}
          <polygon points="211,95 244,88 244,108 211,102" fill="url(#localCarHeadlight)" />

          {/* Ráfagas de velocidad detrás del carro */}
          <line
            x1="84"
            y1="84"
            x2="100"
            y2="84"
            stroke="#00D64F"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="anim-speed-1"
          />
          <line
            x1="76"
            y1="94"
            x2="98"
            y2="94"
            stroke="#FFB500"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="anim-speed-2"
          />

          {/* Silueta principal de la furgoneta técnica UniversSolder */}
          <path
            d="M106 90 L114 71 Q118 66 126 66 L176 66 Q185 66 190 73 L199 84 L209 87 Q214 89 214 94 L214 105 Q214 108 210 108 L108 108 Q104 108 104 104 L104 94 Q104 91 106 90 Z"
            fill="#0F172A"
            stroke="#00D64F"
            strokeWidth="1.8"
          />

          {/* Franja verde lateral UniversSolder */}
          <rect x="106" y="101" width="106" height="3.2" rx="1.5" fill="#00D64F" opacity="0.9" />

          {/* Ventana trasera (muestra el paquete del dispositivo cuando va rumbo al taller o entrega) */}
          <path
            d="M115 84.5 L120 72 Q122 70 126 70 L158 70 L158 84.5 Z"
            fill="#1E293B"
            stroke="#334155"
            strokeWidth="1.1"
          />
          {carryingDevice && (
            <g>
              <rect
                x="126"
                y="74.5"
                width="19"
                height="10"
                rx="2"
                fill="#F8FAFC"
                stroke="#00D64F"
                strokeWidth="1.2"
              />
              <line x1="126" y1="79" x2="145" y2="79" stroke="#00D64F" strokeWidth="1.8" />
            </g>
          )}

          {/* Ventana delantera del conductor */}
          <path
            d="M162 70 L175 70 Q181 70 185 75 L192 84.5 L162 84.5 Z"
            fill="#BAE6FD"
            fillOpacity="0.88"
            stroke="#334155"
            strokeWidth="1.1"
          />

          {/* Muñequito verde (#00D64F) conduciendo dentro del carro */}
          <g>
            {/* Torso verde asomando */}
            <rect x="166" y="80" width="11" height="5.5" rx="2.5" fill="#00D64F" />
            {/* Cabeza redonda verde */}
            <circle cx="172.5" cy="76.2" r="5.6" fill="#00D64F" />
            {/* Ojo y sonrisa amigable mirando al frente */}
            <circle cx="175.2" cy="75.5" r="1.1" fill="#052E16" />
            <path
              d="M173.8 78 Q175.4 79.2 177 78"
              fill="none"
              stroke="#052E16"
              strokeWidth="1"
              strokeLinecap="round"
            />
            {/* Volante y bracito verde */}
            <line
              x1="184"
              y1="78.5"
              x2="181.5"
              y2="84.5"
              stroke="#0F172A"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <line
              x1="175.5"
              y1="81.5"
              x2="182.5"
              y2="80.5"
              stroke="#00D64F"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>

          {/* Faro delantero amarillo y luz trasera roja */}
          <rect x="210" y="92" width="4.5" height="5" rx="1.4" fill="#FDE047" />
          <rect x="103.5" y="92" width="3.2" height="5.5" rx="1" fill="#EF4444" />

          {/* Rueda trasera girando */}
          <g className="anim-wheel">
            <circle cx="127" cy="108" r="8.5" fill="#020617" stroke="#CBD5E1" strokeWidth="1.4" />
            <circle cx="127" cy="108" r="3.6" fill="#00D64F" />
            <line x1="127" y1="102.5" x2="127" y2="113.5" stroke="#020617" strokeWidth="1.3" />
            <line x1="121.5" y1="108" x2="132.5" y2="108" stroke="#020617" strokeWidth="1.3" />
          </g>

          {/* Rueda delantera girando */}
          <g className="anim-wheel">
            <circle cx="192" cy="108" r="8.5" fill="#020617" stroke="#CBD5E1" strokeWidth="1.4" />
            <circle cx="192" cy="108" r="3.6" fill="#00D64F" />
            <line x1="192" y1="102.5" x2="192" y2="113.5" stroke="#020617" strokeWidth="1.3" />
            <line x1="186.5" y1="108" x2="197.5" y2="108" stroke="#020617" strokeWidth="1.3" />
          </g>
        </g>

        {/* Logo oficial UniversSolder (Univers en blanco, Solder en verde) ampliado y siempre legible */}
        <g transform={facingLeft ? 'translate(120, 86.5)' : 'translate(115, 86.5)'}>
          <rect
            x="0"
            y="0"
            width="84"
            height="12.5"
            rx="4"
            fill="#020617"
            stroke="#00D64F"
            strokeWidth="1.1"
          />
          <polygon
            points="7.2,2.4 4.7,6.5 7,6.5 5.9,10.2 10.1,5.4 7.6,5.4"
            fill="#00D64F"
          />
          <text
            x="47"
            y="8.7"
            textAnchor="middle"
            fontSize="7.4"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
            letterSpacing="0.15"
          >
            <tspan fill="#FFFFFF">Univers</tspan>
            <tspan fill="#00D64F">Solder</tspan>
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Muñequito verde animado SnapFix (#00D64F) caminando con su equipo hacia el destino.
 */
function GreenWalkerFigure() {
  return (
    <g className="anim-walk-journey">
      <g className="anim-walk-bob">
        {/* Sombra en el piso */}
        <ellipse cx="72" cy="105" rx="14" ry="3.5" fill="#00D64F" opacity="0.22" />

        {/* Pierna trasera */}
        <g className="anim-leg-b">
          <line
            x1="71"
            y1="78"
            x2="66"
            y2="101"
            stroke="#16A34A"
            strokeWidth="5.2"
            strokeLinecap="round"
          />
          <ellipse cx="67.5" cy="102" rx="4.2" ry="2.4" fill="#15803D" />
        </g>

        {/* Brazo trasero */}
        <g className="anim-arm-swing">
          <line
            x1="70"
            y1="57"
            x2="60"
            y2="71"
            stroke="#16A34A"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
        </g>

        {/* Torso verde SnapFix */}
        <rect
          x="63.5"
          y="51"
          width="16"
          height="29"
          rx="8"
          fill="#00D64F"
        />
        {/* Brillo sutil del torso */}
        <rect
          x="66"
          y="54"
          width="4"
          height="16"
          rx="2"
          fill="#86EFAC"
          opacity="0.55"
        />

        {/* Pierna delantera */}
        <g className="anim-leg-a">
          <line
            x1="72"
            y1="78"
            x2="77"
            y2="101"
            stroke="#00D64F"
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          <ellipse cx="79" cy="102" rx="4.4" ry="2.5" fill="#16A34A" />
        </g>

        {/* Brazo delantero llevando cajita/equipo */}
        <path
          d="M74 58 L84 66 L90 64"
          fill="none"
          stroke="#00D64F"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Cajita del equipo a reparar */}
        <rect
          x="85"
          y="55"
          width="15"
          height="12"
          rx="2.5"
          fill="#F8FAFC"
          stroke="#0F172A"
          strokeWidth="1.5"
        />
        <line x1="85" y1="60" x2="100" y2="60" stroke="#00D64F" strokeWidth="2" />

        {/* Cabeza redonda del muñequito verde */}
        <circle cx="72" cy="39" r="10.5" fill="#00D64F" />
        {/* Ojo y sonrisa amigable mirando hacia la derecha */}
        <circle cx="76" cy="37.5" r="1.7" fill="#052E16" />
        <path
          d="M74 42 Q77 44.5 79.5 42"
          fill="none"
          stroke="#052E16"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

export default function FulfillmentSceneAnimation({
  method,
  workshopAddress = DEFAULT_WORKSHOP_ADDRESS,
  localPickupConfirmed = false,
  localPickupPhase,
  upsPhase = 'inbound',
}: FulfillmentSceneAnimationProps) {
  const { t } = useLanguage();
  const shortLocation = formatWorkshopShortLocation(workshopAddress);
  const resolvedPickupPhase: 'coordinating' | 'outbound' | 'return' | 'delivery' =
    localPickupPhase ?? (localPickupConfirmed ? 'return' : 'coordinating');
  const isReturningToWorkshop = resolvedPickupPhase === 'return';
  const isDeliveringToHome = resolvedPickupPhase === 'delivery';
  const isUpsDelivery = upsPhase === 'delivery';

  return (
    <div
      key={`${method}-${resolvedPickupPhase}-${upsPhase}`}
      className="anim-scene-enter overflow-hidden rounded-2xl border border-snap-green-border bg-slate-50"
    >
      {/* ==================== 1. UPS: CAMIÓN EN CAMINO POR CARRETERA ==================== */}
      {method === 'UPS_SHIPPING' && (
        <div>
          <svg
            viewBox="0 0 560 132"
            className="block h-32 w-full sm:h-36"
            role="img"
            aria-label={t(
              'Animación de camión UPS en carretera',
              'UPS truck driving on highway animation'
            )}
          >
            <defs>
              <linearGradient id="upsSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0F172A" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#00D64F" stopOpacity="0.06" />
              </linearGradient>
              <linearGradient id="headlightCone" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#FDE047" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Fondo cielo/horizonte */}
            <rect width="560" height="132" fill="url(#upsSkyGrad)" />

            {/* Escenario deslizante (nubes, colinas y pinos en la carretera) */}
            <g className="anim-scenery">
              {[0, 280, 560].map((offset) => (
                <g key={offset} transform={`translate(${offset}, 0)`}>
                  {/* Nubes */}
                  <g fill="#94A3B8" opacity="0.22">
                    <rect x="36" y="18" width="44" height="12" rx="6" />
                    <circle cx="52" cy="18" r="7" />
                    <rect x="175" y="12" width="38" height="10" rx="5" />
                    <circle cx="192" cy="12" r="6" />
                  </g>
                  {/* Colinas lejanas */}
                  <path
                    d="M0 90 Q70 52 140 90 T280 90 Z"
                    fill="#16A34A"
                    opacity="0.14"
                  />
                  {/* Árboles al borde de la carretera */}
                  <g>
                    <rect x="62" y="79" width="4" height="11" fill="#64748B" opacity="0.55" />
                    <polygon points="64,58 53,80 75,80" fill="#16A34A" opacity="0.55" />

                    <rect x="198" y="81" width="4" height="9" fill="#64748B" opacity="0.55" />
                    <polygon points="200,63 190,82 210,82" fill="#00D64F" opacity="0.45" />
                  </g>
                  {/* Poste de milla */}
                  <rect x="130" y="79" width="3" height="11" rx="1" fill="#94A3B8" opacity="0.5" />
                </g>
              ))}
            </g>

            {/* Carretera asfaltada */}
            <rect x="0" y="90" width="560" height="42" fill="#1E293B" />
            <line x1="0" y1="90" x2="560" y2="90" stroke="#475569" strokeWidth="2" />
            <line x1="0" y1="128" x2="560" y2="128" stroke="#334155" strokeWidth="2" />

            {/* Líneas punteadas amarillas en movimiento */}
            <line
              x1="0"
              y1="111"
              x2="640"
              y2="111"
              stroke="#FFB500"
              strokeWidth="3.2"
              strokeDasharray="22 18"
              strokeLinecap="round"
              className="anim-road-dash"
            />

            {/* Destino señalizado a la derecha (letrero ampliado para UniversSolder) */}
            <g transform="translate(442, 46)">
              <rect x="52" y="26" width="3.5" height="20" fill="#64748B" />
              <rect
                x="0"
                y="4"
                width="108"
                height="24"
                rx="7"
                fill="#0F172A"
                stroke="#00D64F"
                strokeWidth="1.6"
              />
              {isUpsDelivery ? (
                <text
                  x="54"
                  y="19.5"
                  textAnchor="middle"
                  fill="#00D64F"
                  fontSize="9.2"
                  fontWeight="900"
                  fontFamily="system-ui, sans-serif"
                >
                  {t('TU CASA', 'YOUR HOME')}
                </text>
              ) : (
                <text
                  x="54"
                  y="19.5"
                  textAnchor="middle"
                  fontSize="9.6"
                  fontWeight="900"
                  fontFamily="system-ui, sans-serif"
                >
                  <tspan fill="#FFFFFF">Univers</tspan>
                  <tspan fill="#00D64F">Solder</tspan>
                </text>
              )}
            </g>

            {/* Camión UPS circulando por carretera */}
            <g className="anim-truck-cruise">
              <g className="anim-truck-bounce">
                {/* Ráfagas de velocidad detrás del camión */}
                <line
                  x1="138"
                  y1="56"
                  x2="168"
                  y2="56"
                  stroke="#00D64F"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="anim-speed-1"
                />
                <line
                  x1="124"
                  y1="68"
                  x2="162"
                  y2="68"
                  stroke="#FFB500"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="anim-speed-2"
                />
                <line
                  x1="142"
                  y1="79"
                  x2="166"
                  y2="79"
                  stroke="#94A3B8"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="anim-speed-3"
                />

                {/* Sombra bajo el camión */}
                <ellipse cx="255" cy="99" rx="76" ry="5" fill="#020617" opacity="0.45" />

                {/* Cono de luz frontal */}
                <polygon points="334,76 382,66 382,92 334,84" fill="url(#headlightCone)" />

                {/* Caja trasera clásica UPS marrón oscuro */}
                <rect
                  x="176"
                  y="40"
                  width="106"
                  height="50"
                  rx="6"
                  fill="#4A2511"
                  stroke="#2B1408"
                  strokeWidth="1.6"
                />
                {/* Franja dorada superior */}
                <rect x="177" y="45" width="104" height="3.5" fill="#FFB500" opacity="0.9" />

                {/* Escudo clásico UPS en dorado */}
                <g transform="translate(216, 53)">
                  <path
                    d="M0 2 Q13 -1 26 2 L26 16 Q26 25 13 29 Q0 25 0 16 Z"
                    fill="#FFB500"
                    stroke="#2B1408"
                    strokeWidth="1.3"
                  />
                  <path
                    d="M2.5 5 Q13 3 23.5 5 L23.5 15.5 Q23.5 22.5 13 26 Q2.5 22.5 2.5 15.5 Z"
                    fill="#3B1D0E"
                  />
                  <text
                    x="13"
                    y="18.5"
                    textAnchor="middle"
                    fill="#FFB500"
                    fontSize="8.5"
                    fontWeight="900"
                    fontFamily="system-ui, sans-serif"
                  >
                    UPS
                  </text>
                </g>

                {/* Cabina delantera del camión */}
                <path
                  d="M282 52 L314 52 Q324 52 329 63 L335 74 L335 90 L282 90 Z"
                  fill="#5C2F16"
                  stroke="#2B1408"
                  strokeWidth="1.6"
                />
                {/* Parabrisas */}
                <path
                  d="M291 57 L313 57 Q319 57 322 65 L325 71 L291 71 Z"
                  fill="#BAE6FD"
                  opacity="0.9"
                />
                <line
                  x1="297"
                  y1="59"
                  x2="306"
                  y2="69"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  opacity="0.7"
                />
                {/* Faro delantero y luz trasera */}
                <rect x="331" y="77" width="5" height="6" rx="1.5" fill="#FDE047" />
                <rect x="174" y="76" width="3.5" height="7" rx="1" fill="#EF4444" />
                {/* Parachoques */}
                <rect x="328" y="86" width="10" height="4.5" rx="2" fill="#94A3B8" />
                <rect x="173" y="86" width="10" height="4.5" rx="2" fill="#94A3B8" />

                {/* Rueda trasera girando */}
                <g className="anim-wheel">
                  <circle cx="206" cy="91" r="11" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
                  <circle cx="206" cy="91" r="5" fill="#E2E8F0" />
                  <line x1="206" y1="84" x2="206" y2="98" stroke="#475569" strokeWidth="1.6" />
                  <line x1="199" y1="91" x2="213" y2="91" stroke="#475569" strokeWidth="1.6" />
                </g>

                {/* Rueda delantera girando */}
                <g className="anim-wheel">
                  <circle cx="308" cy="91" r="11" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
                  <circle cx="308" cy="91" r="5" fill="#E2E8F0" />
                  <line x1="308" y1="84" x2="308" y2="98" stroke="#475569" strokeWidth="1.6" />
                  <line x1="301" y1="91" x2="315" y2="91" stroke="#475569" strokeWidth="1.6" />
                </g>
              </g>
            </g>
          </svg>
          <div className="flex items-center justify-between border-t border-snap-green-border/60 px-4 py-2 text-[11px] font-bold text-slate-600">
            <span>
              {isUpsDelivery
                ? t(
                    '¡Tu equipo reparado va en camino por UPS rumbo a tu domicilio!',
                    'Your repaired device is on the way via UPS heading to your home!'
                  )
                : t(
                    'Envío UPS Ground en camino · Etiqueta prepagada lista para imprimir',
                    'UPS Ground on the road · Printable prepaid label generated instantly'
                  )}
            </span>
            <span className="font-mono text-snap-green-dark">
              {isUpsDelivery
                ? t('UPS · EN CAMINO AL CLIENTE', 'UPS · ON THE WAY TO CLIENT')
                : t('UPS · 2–3 días', 'UPS · 2–3 days')}
            </span>
          </div>
        </div>
      )}

      {/* ==================== 2. RETIRO / ENTREGA LOCAL: MUÑEQUITO VERDE EN CARRO UNIVERSSOLDER (TALLER ⇄ CASA DEL CLIENTE) ==================== */}
      {method === 'LOCAL_PICKUP' && (
        <div>
          <svg
            viewBox="0 0 560 144"
            className="block h-32 w-full sm:h-36"
            role="img"
            aria-label={
              isReturningToWorkshop
                ? t(
                    'Animación del carro UniversSolder con el muñequito verde regresando desde la casa del cliente hacia el taller',
                    'UniversSolder car with green technician returning from the client home back to the workshop'
                  )
                : t(
                    'Animación del carro UniversSolder con el muñequito verde saliendo del taller hacia la casa del cliente para recoger el dispositivo',
                    'UniversSolder car with green technician driving from the workshop to the client home to pick up the device'
                  )
            }
          >
            <defs>
              <linearGradient id="localSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0F172A" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#00D64F" stopOpacity="0.06" />
              </linearGradient>
              <linearGradient id="localCarHeadlight" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#FDE047" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Fondo cielo/horizonte */}
            <rect width="560" height="144" fill="url(#localSkyGrad)" />

            {/* Nubes y silueta suave de ciudad en el horizonte */}
            <g fill="#64748B" opacity="0.13">
              <rect x="144" y="54" width="28" height="50" rx="4" />
              <rect x="180" y="42" width="34" height="62" rx="4" />
              <rect x="266" y="48" width="38" height="56" rx="4" />
              <rect x="312" y="38" width="32" height="66" rx="4" />
              <rect x="378" y="52" width="30" height="52" rx="4" />
            </g>
            <g fill="#94A3B8" opacity="0.2">
              <rect x="160" y="16" width="42" height="10" rx="5" />
              <circle cx="176" cy="16" r="6" />
              <rect x="340" y="14" width="46" height="11" rx="5.5" />
              <circle cx="358" cy="14" r="6.5" />
            </g>

            {/* Carretera asfaltada conectando el Taller con la Casa del Cliente */}
            <rect x="0" y="104" width="560" height="40" fill="#1E293B" />
            <line x1="0" y1="104" x2="560" y2="104" stroke="#475569" strokeWidth="1.8" />
            <line x1="0" y1="140" x2="560" y2="140" stroke="#334155" strokeWidth="1.8" />

            {/* Línea central de la calle */}
            <line
              x1="122"
              y1="123"
              x2="452"
              y2="123"
              stroke="#00D64F"
              strokeWidth="2.6"
              strokeDasharray="16 14"
              strokeLinecap="round"
              opacity="0.7"
              className={isReturningToWorkshop ? 'anim-road-dash-rev' : 'anim-road-dash'}
            />

            {/* ==================== LADO IZQUIERDO: TALLER UNIVERSSOLDER (AMPLIADO) ==================== */}
            <g transform="translate(8, 22)">
              {/* Letrero superior ampliado del Taller UniversSolder */}
              <rect
                x="2"
                y="0"
                width="108"
                height="19"
                rx="5.5"
                fill="#0F172A"
                stroke="#00D64F"
                strokeWidth="1.5"
              />
              <text
                x="56"
                y="12.6"
                textAnchor="middle"
                fontSize="8.8"
                fontWeight="900"
                fontFamily="system-ui, sans-serif"
              >
                <tspan fill="#FFFFFF">Univers</tspan>
                <tspan fill="#00D64F">Solder</tspan>
              </text>

              {/* Estructura del taller ampliada */}
              <rect
                x="4"
                y="21"
                width="104"
                height="61"
                rx="6"
                fill="#0F172A"
                stroke="#334155"
                strokeWidth="1.6"
              />
              {/* Toldo verde con franjas */}
              <path d="M1 21 L111 21 L108 31 L4 31 Z" fill="#00D64F" />
              <rect x="18" y="21" width="13" height="10" fill="#0F172A" opacity="0.22" />
              <rect x="49" y="21" width="13" height="10" fill="#0F172A" opacity="0.22" />
              <rect x="80" y="21" width="13" height="10" fill="#0F172A" opacity="0.22" />

              {/* Puerta de garage / taller iluminada */}
              <rect
                x="13"
                y="40"
                width="30"
                height="42"
                rx="3.5"
                fill="#00D64F"
                opacity="0.22"
                stroke="#00D64F"
                strokeWidth="1.4"
              />
              <circle cx="37" cy="61" r="1.8" fill="#00D64F" />

              {/* Ventana técnica con rayo */}
              <rect
                x="51"
                y="40"
                width="48"
                height="24"
                rx="3.5"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="1.2"
              />
              <rect x="57" y="46" width="18" height="9" rx="1.5" fill="#00D64F" opacity="0.7" />
              <polygon points="86,45 82,52 86,52 84,58 91,50 87,50" fill="#FFB500" />

              {/* Etiqueta inferior TALLER */}
              <rect x="19" y="88" width="74" height="15" rx="7.5" fill="#0F172A" stroke="#00D64F" strokeWidth="1.2" />
              <text
                x="56"
                y="98.3"
                textAnchor="middle"
                fill="#00D64F"
                fontSize="7.5"
                fontWeight="900"
                fontFamily="system-ui, sans-serif"
              >
                {t('TALLER', 'WORKSHOP')}
              </text>
            </g>

            {/* ==================== LADO DERECHO: CASA DEL CLIENTE ==================== */}
            <g transform="translate(446, 18)">
              {/* Árbol pequeño junto a la casa */}
              <rect x="88" y="66" width="4" height="20" rx="1.5" fill="#64748B" opacity="0.8" />
              <circle cx="90" cy="58" r="10" fill="#16A34A" opacity="0.85" />
              <circle cx="95" cy="62" r="6" fill="#00D64F" opacity="0.75" />

              {/* Chimenea */}
              <rect x="64" y="18" width="10" height="18" rx="1.5" fill="#334155" stroke="#475569" strokeWidth="1.2" />

              {/* Cuerpo principal de la casa */}
              <rect
                x="14"
                y="42"
                width="68"
                height="44"
                rx="4"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="1.6"
              />

              {/* Techo a dos aguas con borde verde SnapFix */}
              <polygon
                points="6,45 48,14 90,45"
                fill="#1E293B"
                stroke="#00D64F"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Ventanita redonda en el ático */}
              <circle cx="48" cy="34" r="4.5" fill="#FEF08A" opacity="0.85" stroke="#0F172A" strokeWidth="1.2" />

              {/* Puerta principal de la casa */}
              <rect
                x="24"
                y="57"
                width="18"
                height="29"
                rx="3"
                fill="#1E293B"
                stroke="#00D64F"
                strokeWidth="1.4"
              />
              <circle cx="38" cy="72" r="1.6" fill="#FFB500" />

              {/* Ventana iluminada acogedora */}
              <rect
                x="50"
                y="54"
                width="22"
                height="18"
                rx="3"
                fill="#FEF08A"
                fillOpacity="0.82"
                stroke="#334155"
                strokeWidth="1.4"
              />
              <line x1="61" y1="54" x2="61" y2="72" stroke="#1E293B" strokeWidth="1.2" />
              <line x1="50" y1="63" x2="72" y2="63" stroke="#1E293B" strokeWidth="1.2" />

              {/* Sello de recogida confirmada o pin verde sobre la casa */}
              <g className="anim-pin-float">
                <circle cx="48" cy="5" r="7.5" fill="#00D64F" />
                {isReturningToWorkshop ? (
                  <path
                    d="M44.5 5.2 L47 7.6 L51.8 2.8"
                    fill="none"
                    stroke="#020617"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <circle cx="48" cy="5" r="2.6" fill="#020617" />
                )}
              </g>

              {/* Etiqueta inferior CASA DEL CLIENTE */}
              <rect x="6" y="92" width="84" height="15" rx="7.5" fill="#00D64F" />
              <text
                x="48"
                y="102.3"
                textAnchor="middle"
                fill="#020617"
                fontSize="7.5"
                fontWeight="900"
                fontFamily="system-ui, sans-serif"
              >
                {t('TU CASA', 'YOUR HOME')}
              </text>
            </g>

            {/* ==================== CARRO UNIVERSSOLDER CON MUÑEQUITO VERDE ==================== */}
            <UniversSolderServiceCar
              facingLeft={isReturningToWorkshop}
              carryingDevice={isReturningToWorkshop || isDeliveringToHome}
            />
          </svg>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-snap-green-border/60 px-4 py-2 text-[11px] font-bold text-slate-600">
            <span>
              {isDeliveringToHome
                ? t(
                    '¡Tu equipo reparado va en camino a tu domicilio! Entrega / Pago con firma y recibo oficial',
                    'Your repaired device is on the way to your home! Delivery / Payment with signature and official receipt'
                  )
                : isReturningToWorkshop
                  ? t(
                      '¡Dispositivo recogido! Vehículo UniversSolder de regreso de tu casa hacia el taller',
                      'Device picked up! UniversSolder vehicle returning from your home to the workshop'
                    )
                  : resolvedPickupPhase === 'outbound'
                    ? t(
                        'Técnico en camino en vehículo UniversSolder hacia tu domicilio para recoger tu dispositivo',
                        'Technician driving the UniversSolder vehicle to your address to pick up your device'
                      )
                    : t(
                        'Nuestro técnico irá en vehículo UniversSolder hacia tu domicilio para recoger y entregar tu equipo',
                        'Our technician will drive the UniversSolder vehicle to your home for pickup and return delivery'
                      )}
            </span>
            <span className="font-mono text-snap-green-dark">
              {isDeliveringToHome
                ? t('ENTREGA · TALLER → TU CASA', 'DELIVERY · LAB → YOUR HOME')
                : isReturningToWorkshop
                  ? t('REGRESO · TU CASA → TALLER', 'RETURN · YOUR HOME → LAB')
                  : resolvedPickupPhase === 'outbound'
                    ? t('IDA · TALLER → TU CASA', 'OUTBOUND · LAB → YOUR HOME')
                    : t('TALLER → TU CASA', 'LAB → YOUR HOME')}
            </span>
          </div>
        </div>
      )}

      {/* ==================== 3. VISITA EN EL TALLER: MUÑEQUITO VERDE HACIA EL TALLER ==================== */}
      {method === 'OMAHA_DROPOFF' && (
        <div>
          <svg
            viewBox="0 0 560 132"
            className="block h-32 w-full sm:h-36"
            role="img"
            aria-label={t(
              'Animación de muñequito verde caminando hacia el taller UniversSolder',
              'Green character walking toward UniversSolder workshop animation'
            )}
          >
            {/* Árbol decorativo junto al taller */}
            <g opacity="0.5">
              <rect x="36" y="79" width="5" height="23" rx="2" fill="#64748B" />
              <circle cx="38.5" cy="68" r="14" fill="#16A34A" />
              <circle cx="46" cy="73" r="9" fill="#00D64F" opacity="0.7" />
            </g>

            {/* Sendero hacia la puerta del taller */}
            <rect x="0" y="102" width="560" height="30" fill="#1E293B" opacity="0.18" />
            <line
              x1="0"
              y1="102"
              x2="560"
              y2="102"
              stroke="#00D64F"
              strokeWidth="2"
              opacity="0.45"
            />
            <line
              x1="60"
              y1="115"
              x2="388"
              y2="115"
              stroke="#00D64F"
              strokeWidth="2.5"
              strokeDasharray="7 9"
              strokeLinecap="round"
              opacity="0.6"
            />

            {/* Muñequito verde UniversSolder caminando hacia el taller */}
            <GreenWalkerFigure />

            {/* Edificio del Taller UniversSolder (ampliado) */}
            <g transform="translate(382, 18)">
              {/* Letrero superior ampliado del taller */}
              <rect
                x="12"
                y="0"
                width="128"
                height="22"
                rx="6.5"
                fill="#0F172A"
                stroke="#00D64F"
                strokeWidth="1.8"
              />
              <text
                x="76"
                y="14.5"
                textAnchor="middle"
                fontSize="10.2"
                fontWeight="900"
                fontFamily="system-ui, sans-serif"
              >
                <tspan fill="#FFFFFF">Univers</tspan>
                <tspan fill="#00D64F">Solder</tspan>
              </text>

              {/* Estructura principal del taller ampliada */}
              <rect
                x="8"
                y="24"
                width="136"
                height="62"
                rx="6"
                fill="#0F172A"
                stroke="#334155"
                strokeWidth="1.8"
              />

              {/* Toldo verde y oscuro del taller */}
              <path
                d="M4 24 L148 24 L144 36 L8 36 Z"
                fill="#00D64F"
              />
              <rect x="26" y="24" width="16" height="12" fill="#0F172A" opacity="0.22" />
              <rect x="58" y="24" width="16" height="12" fill="#0F172A" opacity="0.22" />
              <rect x="90" y="24" width="16" height="12" fill="#0F172A" opacity="0.22" />
              <rect x="122" y="24" width="14" height="12" fill="#0F172A" opacity="0.22" />

              {/* Puerta de entrada del taller con brillo acogedor */}
              <rect
                x="22"
                y="45"
                width="30"
                height="41"
                rx="4"
                fill="#00D64F"
                opacity="0.22"
                stroke="#00D64F"
                strokeWidth="1.5"
              />
              <circle cx="46" cy="66" r="2.2" fill="#00D64F" />

              {/* Ventana del banco técnico iluminada */}
              <rect
                x="62"
                y="45"
                width="70"
                height="28"
                rx="4"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="1.4"
              />
              {/* Silueta de estación / monitor de reparación dentro del taller */}
              <rect x="74" y="52" width="26" height="13" rx="2" fill="#00D64F" opacity="0.7" />
              <rect x="84" y="65" width="6" height="4" fill="#94A3B8" />
              <line x1="80" y1="69" x2="94" y2="69" stroke="#94A3B8" strokeWidth="2" />
              {/* Símbolo de rayo técnico */}
              <polygon
                points="115,50 110,60 115,60 112,68 121,57 116,57"
                fill="#FFB500"
              />

              {/* Onda de bienvenida frente a la puerta */}
              <ellipse
                cx="37"
                cy="88"
                rx="16"
                ry="4.5"
                fill="none"
                stroke="#00D64F"
                strokeWidth="1.8"
                className="anim-ripple"
              />
            </g>
          </svg>
          <div className="flex items-center justify-between border-t border-snap-green-border/60 px-4 py-2 text-[11px] font-bold text-slate-600">
            <span>
              {t(
                `Visita directa en ${workshopAddress.streetAddress} · Atención inmediata en recepción`,
                `Direct visit at ${workshopAddress.streetAddress} · Immediate check-in at reception`
              )}
            </span>
            <span className="font-mono text-snap-green-dark">{shortLocation}</span>
          </div>
        </div>
      )}
    </div>
  );
}

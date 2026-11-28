'use client';

import React from 'react';

interface QfpChipProps {
  cx: number;
  cy: number;
  size?: number;
  pinsPerSide?: number;
  labelLines?: [string, string];
}

function QfpChip({
  cx,
  cy,
  size = 132,
  pinsPerSide = 12,
  labelLines,
}: QfpChipProps) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  const pinLen = 14;
  const pinThick = 3;
  const margin = 14;
  const usable = size - margin * 2;
  const step = usable / Math.max(1, pinsPerSide - 1);

  const offsets = Array.from({ length: pinsPerSide }, (_, i) => margin + i * step);

  return (
    <g>
      {/* Pines metálicos en los 4 lados */}
      <g fill="var(--pcb-pin)">
        {offsets.map((off, idx) => (
          <React.Fragment key={idx}>
            {/* Arriba */}
            <rect
              x={x + off - pinThick / 2}
              y={y - pinLen}
              width={pinThick}
              height={pinLen}
              rx={1}
            />
            {/* Abajo */}
            <rect
              x={x + off - pinThick / 2}
              y={y + size}
              width={pinThick}
              height={pinLen}
              rx={1}
            />
            {/* Izquierda */}
            <rect
              x={x - pinLen}
              y={y + off - pinThick / 2}
              width={pinLen}
              height={pinThick}
              rx={1}
            />
            {/* Derecha */}
            <rect
              x={x + size}
              y={y + off - pinThick / 2}
              width={pinLen}
              height={pinThick}
              rx={1}
            />
          </React.Fragment>
        ))}
      </g>

      {/* Sombra y cuerpo biselado del encapsulado QFP */}
      <rect
        x={x + 4}
        y={y + 6}
        width={size}
        height={size}
        rx={10}
        fill="var(--pcb-shadow)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={9}
        fill="var(--pcb-chip-body)"
        stroke="var(--pcb-chip-border)"
        strokeWidth={2}
      />
      <rect
        x={x + 9}
        y={y + 9}
        width={size - 18}
        height={size - 18}
        rx={5}
        fill="var(--pcb-chip-top)"
        stroke="var(--pcb-chip-highlight)"
        strokeWidth={1}
        strokeOpacity={0.55}
      />

      {/* Punto indicador de Pin 1 */}
      <circle
        cx={x + 21}
        cy={y + 21}
        r={3.2}
        fill="var(--pcb-pin)"
        opacity={0.75}
      />

      {/* Grabado láser sutil */}
      {labelLines && (
        <g
          fill="var(--pcb-pin)"
          opacity={0.42}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize={8.5}
          fontWeight={700}
          textAnchor="middle"
        >
          <text x={cx} y={cy - 3}>
            {labelLines[0]}
          </text>
          <text x={cx} y={cy + 10} fontSize={7}>
            {labelLines[1]}
          </text>
        </g>
      )}
    </g>
  );
}

interface SideIcChipProps {
  x: number;
  y: number;
  w: number;
  h: number;
}

function SideIcChip({ x, y, w, h }: SideIcChipProps) {
  const pinLen = 9;
  const pinThick = 2.6;
  const marginX = 9;
  const marginY = 8;

  const pinsHoriz = Math.max(4, Math.min(8, Math.round((w - marginX * 2) / 10) + 1));
  const pinsVert = Math.max(3, Math.min(6, Math.round((h - marginY * 2) / 10) + 1));

  const stepX = (w - marginX * 2) / Math.max(1, pinsHoriz - 1);
  const stepY = (h - marginY * 2) / Math.max(1, pinsVert - 1);

  const xOffsets = Array.from({ length: pinsHoriz }, (_, i) => marginX + i * stepX);
  const yOffsets = Array.from({ length: pinsVert }, (_, i) => marginY + i * stepY);

  return (
    <g>
      {/* Paticas metálicas en los 4 lados del chip */}
      <g fill="var(--pcb-pin)">
        {xOffsets.map((off, idx) => (
          <React.Fragment key={`h-${idx}`}>
            {/* Arriba */}
            <rect
              x={x + off - pinThick / 2}
              y={y - pinLen}
              width={pinThick}
              height={pinLen}
              rx={0.9}
            />
            {/* Abajo */}
            <rect
              x={x + off - pinThick / 2}
              y={y + h}
              width={pinThick}
              height={pinLen}
              rx={0.9}
            />
          </React.Fragment>
        ))}
        {yOffsets.map((off, idx) => (
          <React.Fragment key={`v-${idx}`}>
            {/* Izquierda */}
            <rect
              x={x - pinLen}
              y={y + off - pinThick / 2}
              width={pinLen}
              height={pinThick}
              rx={0.9}
            />
            {/* Derecha */}
            <rect
              x={x + w}
              y={y + off - pinThick / 2}
              width={pinLen}
              height={pinThick}
              rx={0.9}
            />
          </React.Fragment>
        ))}
      </g>

      {/* Sombra y cuerpo biselado del chip */}
      <rect
        x={x + 3}
        y={y + 4}
        width={w}
        height={h}
        rx={6}
        fill="var(--pcb-shadow)"
      />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={5}
        fill="var(--pcb-chip-body)"
        stroke="var(--pcb-chip-border)"
        strokeWidth={1.6}
      />
      <rect
        x={x + 6}
        y={y + 6}
        width={w - 12}
        height={h - 12}
        rx={3}
        fill="var(--pcb-chip-top)"
        stroke="var(--pcb-chip-highlight)"
        strokeWidth={0.85}
        strokeOpacity={0.45}
      />
      {/* Punto indicador de Pin 1 */}
      <circle
        cx={x + 12}
        cy={y + 12}
        r={2}
        fill="var(--pcb-pin)"
        opacity={0.7}
      />
    </g>
  );
}

/**
 * Capa de fondo animada de placa madre PCB (capa más trasera de toda la web).
 * Inspirada en una placa electrónica de precisión simétrica con procesador central,
 * microchips QFP, inductores VRM, pistas de cobre a 45° y pulsos eléctricos vivos.
 * Se adapta automáticamente a modo claro y modo oscuro, respeta `prefers-reduced-motion`
 * y se oculta al imprimir (`.no-print`).
 */
export default function MotherboardBackdrop() {
  // Pistas base de alta densidad a 45° (simétricas respecto al procesador central 960, 540)
  const staticTracePaths = [
    // Bus vertical superior (CPU -> Chip QFP Superior -> Borde superior)
    'M 912 390 L 912 260',
    'M 924 390 L 924 260',
    'M 936 390 L 936 260',
    'M 948 390 L 948 260',
    'M 960 390 L 960 260',
    'M 972 390 L 972 260',
    'M 984 390 L 984 260',
    'M 996 390 L 996 260',
    'M 1008 390 L 1008 260',
    'M 920 112 L 920 0',
    'M 936 112 L 936 0',
    'M 952 112 L 952 0',
    'M 968 112 L 968 0',
    'M 984 112 L 984 0',
    'M 1000 112 L 1000 0',

    // Bus vertical inferior (CPU -> Chip QFP Inferior -> Borde inferior)
    'M 912 690 L 912 820',
    'M 924 690 L 924 820',
    'M 936 690 L 936 820',
    'M 948 690 L 948 820',
    'M 960 690 L 960 820',
    'M 972 690 L 972 820',
    'M 984 690 L 984 820',
    'M 996 690 L 996 820',
    'M 1008 690 L 1008 820',
    'M 920 968 L 920 1080',
    'M 936 968 L 936 1080',
    'M 952 968 L 952 1080',
    'M 968 968 L 968 1080',
    'M 984 968 L 984 1080',
    'M 1000 968 L 1000 1080',

    // Bus horizontal izquierdo (CPU -> Chip QFP Izquierdo -> Borde izquierdo)
    'M 835 492 L 502 492',
    'M 835 508 L 502 508',
    'M 835 524 L 502 524',
    'M 835 540 L 502 540',
    'M 835 556 L 502 556',
    'M 835 572 L 502 572',
    'M 835 588 L 502 588',
    'M 358 492 L 240 492 L 188 440 L 0 440',
    'M 358 508 L 224 508 L 172 456 L 0 456',
    'M 358 524 L 0 524',
    'M 358 540 L 0 540',
    'M 358 556 L 0 556',
    'M 358 572 L 224 572 L 172 624 L 0 624',
    'M 358 588 L 240 588 L 188 640 L 0 640',

    // Bus horizontal derecho (CPU -> Chip QFP Derecho -> Borde derecho)
    'M 1085 492 L 1418 492',
    'M 1085 508 L 1418 508',
    'M 1085 524 L 1418 524',
    'M 1085 540 L 1418 540',
    'M 1085 556 L 1418 556',
    'M 1085 572 L 1418 572',
    'M 1085 588 L 1418 588',
    'M 1562 492 L 1680 492 L 1732 440 L 1920 440',
    'M 1562 508 L 1696 508 L 1748 456 L 1920 456',
    'M 1562 524 L 1920 524',
    'M 1562 540 L 1920 540',
    'M 1562 556 L 1920 556',
    'M 1562 572 L 1696 572 L 1748 624 L 1920 624',
    'M 1562 588 L 1680 588 L 1732 640 L 1920 640',

    // Diagonales a 45° Cuadrante Superior Izquierdo
    'M 860 390 L 730 260 L 560 260 L 450 150 L 450 0',
    'M 876 390 L 750 264 L 580 264 L 472 156 L 472 0',
    'M 892 390 L 770 268 L 605 268 L 494 158 L 494 0',
    'M 835 456 L 690 456 L 560 326 L 340 326 L 220 206 L 0 206',
    'M 835 438 L 708 438 L 578 308 L 360 308 L 242 190 L 0 190',
    'M 835 420 L 726 420 L 596 290 L 382 290 L 264 172 L 0 172',
    'M 888 188 L 700 188 L 600 88 L 280 88 L 192 0',
    'M 888 168 L 716 168 L 616 68 L 304 68 L 236 0',
    'M 430 468 L 430 370 L 320 260 L 140 260 L 80 320 L 0 320',
    'M 410 468 L 410 385 L 305 280 L 125 280 L 65 340 L 0 340',

    // Diagonales a 45° Cuadrante Superior Derecho (espejo exacto)
    'M 1060 390 L 1190 260 L 1360 260 L 1470 150 L 1470 0',
    'M 1044 390 L 1170 264 L 1340 264 L 1448 156 L 1448 0',
    'M 1028 390 L 1150 268 L 1315 268 L 1426 158 L 1426 0',
    'M 1085 456 L 1230 456 L 1360 326 L 1580 326 L 1700 206 L 1920 206',
    'M 1085 438 L 1212 438 L 1342 308 L 1560 308 L 1678 190 L 1920 190',
    'M 1085 420 L 1194 420 L 1324 290 L 1538 290 L 1656 172 L 1920 172',
    'M 1032 188 L 1220 188 L 1320 88 L 1640 88 L 1728 0',
    'M 1032 168 L 1204 168 L 1304 68 L 1616 68 L 1684 0',
    'M 1490 468 L 1490 370 L 1600 260 L 1780 260 L 1840 320 L 1920 320',
    'M 1510 468 L 1510 385 L 1615 280 L 1795 280 L 1855 340 L 1920 340',

    // Diagonales a 45° Cuadrante Inferior Izquierdo
    'M 860 690 L 730 820 L 560 820 L 450 930 L 450 1080',
    'M 876 690 L 750 816 L 580 816 L 472 924 L 472 1080',
    'M 892 690 L 770 812 L 605 812 L 494 922 L 494 1080',
    'M 835 624 L 690 624 L 560 754 L 340 754 L 220 874 L 0 874',
    'M 835 642 L 708 642 L 578 772 L 360 772 L 242 890 L 0 890',
    'M 835 660 L 726 660 L 596 790 L 382 790 L 264 908 L 0 908',
    'M 888 892 L 700 892 L 600 992 L 280 992 L 192 1080',
    'M 888 912 L 716 912 L 616 1012 L 304 1012 L 236 1080',
    'M 430 612 L 430 710 L 320 820 L 140 820 L 80 760 L 0 760',
    'M 410 612 L 410 695 L 305 800 L 125 800 L 65 740 L 0 740',

    // Diagonales a 45° Cuadrante Inferior Derecho (espejo exacto)
    'M 1060 690 L 1190 820 L 1360 820 L 1470 930 L 1470 1080',
    'M 1044 690 L 1170 816 L 1340 816 L 1448 924 L 1448 1080',
    'M 1028 690 L 1150 812 L 1315 812 L 1426 922 L 1426 1080',
    'M 1085 624 L 1230 624 L 1360 754 L 1580 754 L 1700 874 L 1920 874',
    'M 1085 642 L 1212 642 L 1342 772 L 1560 772 L 1678 890 L 1920 890',
    'M 1085 660 L 1194 660 L 1324 790 L 1538 790 L 1656 908 L 1920 908',
    'M 1032 892 L 1220 892 L 1320 992 L 1640 992 L 1728 1080',
    'M 1032 912 L 1204 912 L 1304 1012 L 1616 1012 L 1684 1080',
    'M 1490 612 L 1490 710 L 1600 820 L 1780 820 L 1840 760 L 1920 760',
    'M 1510 612 L 1510 695 L 1615 800 L 1795 800 L 1855 740 L 1920 740',
  ];

  // Rutas electrificadas con pulsos animados de señal (#00D64F) viajando por la placa
  const animatedSignalPulses: Array<{
    d: string;
    cls: string;
    width?: number;
  }> = [
    // CPU -> QFP Superior y borde superior
    { d: 'M 948 390 L 948 260', cls: 'pcb-pulse pcb-pulse-fast' },
    { d: 'M 972 260 L 972 390', cls: 'pcb-pulse pcb-pulse-med pcb-delay-2' },
    { d: 'M 952 112 L 952 0', cls: 'pcb-pulse pcb-pulse-fast pcb-delay-3' },
    // CPU -> QFP Inferior y borde inferior
    { d: 'M 948 690 L 948 820', cls: 'pcb-pulse pcb-pulse-fast pcb-delay-1' },
    { d: 'M 972 820 L 972 690', cls: 'pcb-pulse pcb-pulse-med pcb-delay-4' },
    { d: 'M 968 968 L 968 1080', cls: 'pcb-pulse pcb-pulse-fast pcb-delay-2' },
    // CPU -> QFP Izquierdo -> Borde izquierdo
    { d: 'M 835 524 L 502 524', cls: 'pcb-pulse pcb-pulse-med' },
    { d: 'M 502 556 L 835 556', cls: 'pcb-pulse pcb-pulse-med pcb-delay-3' },
    { d: 'M 358 540 L 0 540', cls: 'pcb-pulse pcb-pulse-slow pcb-delay-1' },
    // CPU -> QFP Derecho -> Borde derecho
    { d: 'M 1085 524 L 1418 524', cls: 'pcb-pulse pcb-pulse-med pcb-delay-1' },
    { d: 'M 1418 556 L 1085 556', cls: 'pcb-pulse pcb-pulse-med pcb-delay-4' },
    { d: 'M 1562 540 L 1920 540', cls: 'pcb-pulse pcb-pulse-slow pcb-delay-2' },
    // Arterias diagonales largas a 45° hacia las 4 esquinas
    {
      d: 'M 860 390 L 730 260 L 560 260 L 450 150 L 450 0',
      cls: 'pcb-pulse pcb-pulse-long',
      width: 2.4,
    },
    {
      d: 'M 1060 390 L 1190 260 L 1360 260 L 1470 150 L 1470 0',
      cls: 'pcb-pulse pcb-pulse-long pcb-delay-2',
      width: 2.4,
    },
    {
      d: 'M 860 690 L 730 820 L 560 820 L 450 930 L 450 1080',
      cls: 'pcb-pulse pcb-pulse-long pcb-delay-3',
      width: 2.4,
    },
    {
      d: 'M 1060 690 L 1190 820 L 1360 820 L 1470 930 L 1470 1080',
      cls: 'pcb-pulse pcb-pulse-long pcb-delay-1',
      width: 2.4,
    },
    // Arterias horizontales-diagonales exteriores
    {
      d: 'M 835 456 L 690 456 L 560 326 L 340 326 L 220 206 L 0 206',
      cls: 'pcb-pulse pcb-pulse-xl pcb-delay-4',
    },
    {
      d: 'M 1085 456 L 1230 456 L 1360 326 L 1580 326 L 1700 206 L 1920 206',
      cls: 'pcb-pulse pcb-pulse-xl pcb-delay-1',
    },
    {
      d: 'M 835 624 L 690 624 L 560 754 L 340 754 L 220 874 L 0 874',
      cls: 'pcb-pulse pcb-pulse-xl pcb-delay-2',
    },
    {
      d: 'M 1085 624 L 1230 624 L 1360 754 L 1580 754 L 1700 874 L 1920 874',
      cls: 'pcb-pulse pcb-pulse-xl pcb-delay-5',
    },
    // Retornos desde bordes hacia chips QFP
    {
      d: 'M 192 0 L 280 88 L 600 88 L 700 188 L 888 188',
      cls: 'pcb-pulse pcb-pulse-long pcb-delay-5',
    },
    {
      d: 'M 1728 1080 L 1640 992 L 1320 992 L 1220 892 L 1032 892',
      cls: 'pcb-pulse pcb-pulse-long pcb-delay-3',
    },
    // Rayos adicionales rápidos en los márgenes laterales (junto a los chips de los lados)
    {
      d: 'M 358 492 L 240 492 L 188 440 L 0 440',
      cls: 'pcb-pulse pcb-pulse-fast pcb-delay-2',
    },
    {
      d: 'M 0 640 L 188 640 L 240 588 L 358 588',
      cls: 'pcb-pulse pcb-pulse-fast pcb-delay-4',
    },
    {
      d: 'M 1562 492 L 1680 492 L 1732 440 L 1920 440',
      cls: 'pcb-pulse pcb-pulse-fast pcb-delay-1',
    },
    {
      d: 'M 1920 640 L 1732 640 L 1680 588 L 1562 588',
      cls: 'pcb-pulse pcb-pulse-fast pcb-delay-3',
    },
    {
      d: 'M 430 468 L 430 370 L 320 260 L 140 260 L 80 320 L 0 320',
      cls: 'pcb-pulse pcb-pulse-med pcb-delay-5',
    },
    {
      d: 'M 0 760 L 80 760 L 140 820 L 320 820 L 430 710 L 430 612',
      cls: 'pcb-pulse pcb-pulse-med pcb-delay-2',
    },
    {
      d: 'M 1490 468 L 1490 370 L 1600 260 L 1780 260 L 1840 320 L 1920 320',
      cls: 'pcb-pulse pcb-pulse-med pcb-delay-1',
    },
    {
      d: 'M 1920 760 L 1840 760 L 1780 820 L 1600 820 L 1490 710 L 1490 612',
      cls: 'pcb-pulse pcb-pulse-med pcb-delay-4',
    },
  ];

  // Matriz simétrica de pads de soldadura (vías metálicas) alrededor del procesador central
  const cpuSideVias: Array<[number, number, boolean]> = [
    // Columna izquierda exterior e interior
    [762, 412, true],
    [762, 456, false],
    [762, 500, false],
    [762, 540, true],
    [762, 580, false],
    [762, 624, false],
    [762, 668, true],
    [796, 434, false],
    [796, 478, true],
    [796, 520, false],
    [796, 560, false],
    [796, 602, true],
    [796, 646, false],
    // Columna derecha interior y exterior (espejo)
    [1124, 434, false],
    [1124, 478, true],
    [1124, 520, false],
    [1124, 560, false],
    [1124, 602, true],
    [1124, 646, false],
    [1158, 412, true],
    [1158, 456, false],
    [1158, 500, false],
    [1158, 540, true],
    [1158, 580, false],
    [1158, 624, false],
    [1158, 668, true],
    // Vías superiores e inferiores alrededor de los QFP
    [834, 290, false],
    [1086, 290, false],
    [834, 790, false],
    [1086, 790, false],
    [600, 396, true],
    [1320, 396, true],
    [600, 684, true],
    [1320, 684, true],
    [320, 260, false],
    [1600, 260, false],
    [320, 820, false],
    [1600, 820, false],
  ];

  // Bloques VRM / inductores y condensadores SMD en las 4 esquinas y laterales
  const smdBlocks: Array<{ x: number; y: number; w: number; h: number }> = [
    // Columna VRM izquierda
    { x: 64, y: 112, w: 62, h: 48 },
    { x: 54, y: 236, w: 84, h: 52 },
    { x: 68, y: 368, w: 58, h: 50 },
    { x: 68, y: 664, w: 58, h: 50 },
    { x: 54, y: 794, w: 84, h: 52 },
    { x: 64, y: 920, w: 62, h: 48 },
    // Columna VRM derecha (espejo)
    { x: 1794, y: 112, w: 62, h: 48 },
    { x: 1782, y: 236, w: 84, h: 52 },
    { x: 1794, y: 368, w: 58, h: 50 },
    { x: 1794, y: 664, w: 58, h: 50 },
    { x: 1782, y: 794, w: 84, h: 52 },
    { x: 1794, y: 920, w: 62, h: 48 },
    // Inductores diagonales intermedios
    { x: 300, y: 110, w: 72, h: 52 },
    { x: 1548, y: 110, w: 72, h: 52 },
    { x: 300, y: 918, w: 72, h: 52 },
    { x: 1548, y: 918, w: 72, h: 52 },
    { x: 632, y: 118, w: 56, h: 38 },
    { x: 1232, y: 118, w: 56, h: 38 },
    { x: 632, y: 924, w: 56, h: 38 },
    { x: 1232, y: 924, w: 56, h: 38 },
  ];

  // Condensadores cilíndricos / separadores de montaje
  const cylindricalCaps: Array<[number, number, number]> = [
    [216, 134, 24],
    [1704, 134, 24],
    [216, 946, 24],
    [1704, 946, 24],
    [664, 344, 17],
    [1256, 344, 17],
    [664, 736, 17],
    [1256, 736, 17],
  ];

  // Filas de resistencias/condensadores micro-SMD
  const microSmdRows: Array<[number, number, number]> = [
    [705, 420, 6],
    [705, 610, 6],
    [1200, 420, 6],
    [1200, 610, 6],
    [820, 140, 5],
    [1085, 140, 5],
    [820, 880, 5],
    [1085, 880, 5],
  ];

  return (
    <div
      aria-hidden="true"
      className="no-print pcb-backdrop-layer pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          {/* Gradiente radial de profundidad del sustrato PCB */}
          <radialGradient id="pcbSubstrateGrad" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stopColor="var(--pcb-bg-center)" />
            <stop offset="100%" stopColor="var(--pcb-bg-edge)" />
          </radialGradient>

          {/* Resplandor verde sutil debajo del procesador central */}
          <radialGradient id="pcbCpuAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--pcb-pulse)" stopOpacity="0.24" />
            <stop offset="55%" stopColor="var(--pcb-pulse)" stopOpacity="0.06" />
            <stop offset="100%" stopColor="var(--pcb-pulse)" stopOpacity="0" />
          </radialGradient>

          {/* Reflejo metálico diagonal que recorre suavemente la placa */}
          <linearGradient id="pcbSheenGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--pcb-sheen)" stopOpacity="0" />
            <stop offset="48%" stopColor="var(--pcb-sheen)" stopOpacity="0.14" />
            <stop offset="52%" stopColor="var(--pcb-pulse)" stopOpacity="0.1" />
            <stop offset="100%" stopColor="var(--pcb-sheen)" stopOpacity="0" />
          </linearGradient>

          {/* Patrón micro-retícula de máscara de soldadura */}
          <pattern
            id="pcbMicroGrid"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="12" cy="12" r="0.85" fill="var(--pcb-trace-fine)" />
          </pattern>

          {/* Filtro glow ligero exclusivamente para los pulsos eléctricos */}
          <filter id="pcbPulseGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 1. Sustrato base de la placa madre */}
        <rect width="1920" height="1080" fill="url(#pcbSubstrateGrad)" />
        <rect width="1920" height="1080" fill="url(#pcbMicroGrid)" opacity="0.65" />

        {/* 2. Pistas grabadas de cobre a 45° */}
        <g
          fill="none"
          stroke="var(--pcb-trace)"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {staticTracePaths.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {/* 3. Pulsos eléctricos vivos recorriendo las pistas a 45° */}
        <g
          fill="none"
          stroke="var(--pcb-pulse)"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#pcbPulseGlow)"
        >
          {animatedSignalPulses.map((p, idx) => (
            <path
              key={idx}
              d={p.d}
              strokeWidth={p.width ?? 2}
              className={p.cls}
            />
          ))}
        </g>

        {/* 4. Aura respirante bajo el procesador central */}
        <ellipse
          cx={960}
          cy={540}
          rx={270}
          ry={290}
          fill="url(#pcbCpuAura)"
          className="pcb-core-breathe"
        />

        {/* 5. Chips laterales e inductores VRM con paticas metálicas */}
        <g>
          {smdBlocks.map((b, idx) => (
            <SideIcChip key={idx} x={b.x} y={b.y} w={b.w} h={b.h} />
          ))}
        </g>

        {/* 6. Condensadores cilíndricos / postes de montaje */}
        <g>
          {cylindricalCaps.map(([cx, cy, r], idx) => (
            <g key={idx}>
              <circle cx={cx + 3} cy={cy + 4} r={r} fill="var(--pcb-shadow)" />
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="var(--pcb-chip-body)"
                stroke="var(--pcb-chip-border)"
                strokeWidth={2}
              />
              <circle
                cx={cx}
                cy={cy}
                r={r * 0.68}
                fill="var(--pcb-chip-top)"
                stroke="var(--pcb-pin)"
                strokeWidth={1.2}
                strokeOpacity={0.55}
              />
              <line
                x1={cx - r * 0.38}
                y1={cy}
                x2={cx + r * 0.38}
                y2={cy}
                stroke="var(--pcb-pin)"
                strokeWidth={1.3}
                opacity={0.45}
              />
            </g>
          ))}
        </g>

        {/* 7. Micro-resistencias y condensadores SMD */}
        <g>
          {microSmdRows.map(([rx, ry, count], rowIdx) =>
            Array.from({ length: count }, (_, i) => {
              const yPos = ry + i * 14;
              return (
                <g key={`${rowIdx}-${i}`}>
                  <rect
                    x={rx - 4}
                    y={yPos}
                    width={4}
                    height={6}
                    rx={1}
                    fill="var(--pcb-pin)"
                    opacity={0.65}
                  />
                  <rect
                    x={rx}
                    y={yPos}
                    width={10}
                    height={6}
                    rx={1}
                    fill="var(--pcb-chip-body)"
                    stroke="var(--pcb-chip-border)"
                    strokeWidth={0.8}
                  />
                  <rect
                    x={rx + 10}
                    y={yPos}
                    width={4}
                    height={6}
                    rx={1}
                    fill="var(--pcb-pin)"
                    opacity={0.65}
                  />
                </g>
              );
            })
          )}
        </g>

        {/* 8. Matriz de pads de soldadura / vías metálicas */}
        <g>
          {cpuSideVias.map(([vx, vy, glowing], idx) => (
            <g key={idx}>
              <circle
                cx={vx}
                cy={vy}
                r={5.5}
                fill="var(--pcb-via-ring)"
                opacity={0.55}
              />
              <circle
                cx={vx}
                cy={vy}
                r={2.8}
                fill={glowing ? 'var(--pcb-pulse)' : 'var(--pcb-via-core)'}
                className={glowing ? `pcb-via-pulse pcb-delay-${(idx % 5) + 1}` : undefined}
              />
            </g>
          ))}
        </g>

        {/* 9. Cuatro microchips QFP satélite (Arriba, Abajo, Izquierda, Derecha) */}
        <QfpChip cx={960} cy={186} size={132} pinsPerSide={12} labelLines={['US-MCU', 'LAB-01']} />
        <QfpChip cx={960} cy={894} size={132} pinsPerSide={12} labelLines={['US-PWR', 'PMIC-4']} />
        <QfpChip cx={430} cy={540} size={132} pinsPerSide={12} labelLines={['US-DSP', 'CORE-L']} />
        <QfpChip cx={1490} cy={540} size={132} pinsPerSide={12} labelLines={['US-IO', 'CORE-R']} />

        {/* 10. Procesador / Socket Central (inspirado directamente en la imagen de referencia) */}
        <g>
          {/* Sombra del socket */}
          <rect
            x={844}
            y={399}
            width={244}
            height={296}
            rx={34}
            fill="var(--pcb-shadow)"
          />
          {/* Marco exterior metálico biselado */}
          <rect
            x={838}
            y={392}
            width={244}
            height={296}
            rx={32}
            fill="var(--pcb-chip-body)"
            stroke="var(--pcb-chip-border)"
            strokeWidth={3}
          />
          {/* Bisel metálico luminoso intermedio */}
          <rect
            x={856}
            y={410}
            width={208}
            height={260}
            rx={24}
            fill="none"
            stroke="var(--pcb-chip-highlight)"
            strokeWidth={3.2}
            strokeOpacity={0.78}
          />
          {/* Cuerpo del disipador central */}
          <rect
            x={868}
            y={422}
            width={184}
            height={236}
            rx={18}
            fill="var(--pcb-chip-top)"
            stroke="var(--pcb-chip-border)"
            strokeWidth={2}
          />
          {/* Panel interior elevado */}
          <rect
            x={892}
            y={448}
            width={136}
            height={184}
            rx={12}
            fill="var(--pcb-chip-body)"
            stroke="var(--pcb-chip-highlight)"
            strokeWidth={1.4}
            strokeOpacity={0.45}
          />
          {/* Ranuras dobles características del procesador central */}
          <rect
            x={934}
            y={512}
            width={52}
            height={12}
            rx={3}
            fill="var(--pcb-chip-top)"
            stroke="var(--pcb-chip-highlight)"
            strokeWidth={1}
            strokeOpacity={0.45}
          />
          <rect
            x={934}
            y={556}
            width={52}
            height={12}
            rx={3}
            fill="var(--pcb-chip-top)"
            stroke="var(--pcb-chip-highlight)"
            strokeWidth={1}
            strokeOpacity={0.45}
          />
          {/* Micro-indicador de energía en el núcleo */}
          <line
            x1={942}
            y1={540}
            x2={978}
            y2={540}
            stroke="var(--pcb-pulse)"
            strokeWidth={2.2}
            strokeLinecap="round"
            className="pcb-core-breathe"
          />
          {/* Tornillos / puntos de retención en las 4 esquinas del socket */}
          {[
            [882, 438],
            [1038, 438],
            [882, 642],
            [1038, 642],
          ].map(([sx, sy], idx) => (
            <circle
              key={idx}
              cx={sx}
              cy={sy}
              r={3.2}
              fill="var(--pcb-pin)"
              opacity={0.7}
            />
          ))}
        </g>

        {/* 11. Reflejo metálico diagonal sutil en movimiento */}
        <rect
          x={-480}
          y={0}
          width={560}
          height={1080}
          fill="url(#pcbSheenGrad)"
          className="pcb-sheen"
        />
      </svg>

      {/* Viñeta suave para que todas las tarjetas y textos mantengan máxima legibilidad */}
      <div className="pcb-vignette absolute inset-0" />
    </div>
  );
}

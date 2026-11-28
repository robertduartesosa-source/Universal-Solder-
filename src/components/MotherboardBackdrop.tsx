'use client';

import React, { useEffect, useRef } from 'react';

const BOARD_W = 1920;
const BOARD_H = 1080;

type Point = readonly [number, number];

interface QfpChipDef {
  cx: number;
  cy: number;
  size: number;
  pinsPerSide: number;
  labelLines: [string, string];
}

interface SideChipDef {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RayDef {
  points: readonly Point[];
  speed: number; // Unidades SVG por segundo (suave y lento)
  tailLen: number;
  gap: number;
  phase: number;
  width?: number;
}

interface CompiledRay {
  points: readonly Point[];
  segLengths: number[];
  totalLen: number;
  speed: number;
  tailLen: number;
  cycleLen: number;
  phase: number;
  width: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const QFP_CHIPS: readonly QfpChipDef[] = [
  { cx: 960, cy: 186, size: 132, pinsPerSide: 12, labelLines: ['US-MCU', 'LAB-01'] },
  { cx: 960, cy: 894, size: 132, pinsPerSide: 12, labelLines: ['US-PWR', 'PMIC-4'] },
  { cx: 430, cy: 540, size: 132, pinsPerSide: 12, labelLines: ['US-DSP', 'CORE-L'] },
  { cx: 1490, cy: 540, size: 132, pinsPerSide: 12, labelLines: ['US-IO', 'CORE-R'] },
];

const SIDE_CHIPS: readonly SideChipDef[] = [
  // Columna lateral izquierda
  { x: 64, y: 112, w: 62, h: 48 },
  { x: 54, y: 236, w: 84, h: 52 },
  { x: 68, y: 368, w: 58, h: 50 },
  { x: 68, y: 664, w: 58, h: 50 },
  { x: 54, y: 794, w: 84, h: 52 },
  { x: 64, y: 920, w: 62, h: 48 },
  // Columna lateral derecha (espejo)
  { x: 1794, y: 112, w: 62, h: 48 },
  { x: 1782, y: 236, w: 84, h: 52 },
  { x: 1794, y: 368, w: 58, h: 50 },
  { x: 1794, y: 664, w: 58, h: 50 },
  { x: 1782, y: 794, w: 84, h: 52 },
  { x: 1794, y: 920, w: 62, h: 48 },
  // Chips intermedios diagonales
  { x: 300, y: 110, w: 72, h: 52 },
  { x: 1548, y: 110, w: 72, h: 52 },
  { x: 300, y: 918, w: 72, h: 52 },
  { x: 1548, y: 918, w: 72, h: 52 },
  { x: 632, y: 118, w: 56, h: 38 },
  { x: 1232, y: 118, w: 56, h: 38 },
  { x: 632, y: 924, w: 56, h: 38 },
  { x: 1232, y: 924, w: 56, h: 38 },
];

const CYLINDRICAL_CAPS: readonly (readonly [number, number, number])[] = [
  [216, 134, 24],
  [1704, 134, 24],
  [216, 946, 24],
  [1704, 946, 24],
  [664, 344, 17],
  [1256, 344, 17],
  [664, 736, 17],
  [1256, 736, 17],
];

const MICRO_SMD_ROWS: readonly (readonly [number, number, number])[] = [
  [705, 420, 6],
  [705, 610, 6],
  [1200, 420, 6],
  [1200, 610, 6],
  [820, 140, 5],
  [1085, 140, 5],
  [820, 880, 5],
  [1085, 880, 5],
];

const CPU_SIDE_VIAS: readonly (readonly [number, number, boolean])[] = [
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

const GLOWING_VIAS: readonly (readonly [number, number, number])[] = CPU_SIDE_VIAS.filter(
  ([, , glowing]) => glowing
).map(([x, y], idx) => [x, y, idx * 0.9] as const);

// Todas las pistas de cobre a 45° unificadas en un solo <path> para carga instantánea en móvil y escritorio
const STATIC_TRACES_D = [
  // Bus vertical superior
  'M912 390V260',
  'M924 390V260',
  'M936 390V260',
  'M948 390V260',
  'M960 390V260',
  'M972 390V260',
  'M984 390V260',
  'M996 390V260',
  'M1008 390V260',
  'M920 112V0',
  'M936 112V0',
  'M952 112V0',
  'M968 112V0',
  'M984 112V0',
  'M1000 112V0',
  // Bus vertical inferior
  'M912 690V820',
  'M924 690V820',
  'M936 690V820',
  'M948 690V820',
  'M960 690V820',
  'M972 690V820',
  'M984 690V820',
  'M996 690V820',
  'M1008 690V820',
  'M920 968V1080',
  'M936 968V1080',
  'M952 968V1080',
  'M968 968V1080',
  'M984 968V1080',
  'M1000 968V1080',
  // Bus horizontal izquierdo
  'M835 492H502',
  'M835 508H502',
  'M835 524H502',
  'M835 540H502',
  'M835 556H502',
  'M835 572H502',
  'M835 588H502',
  'M358 492H240L188 440H0',
  'M358 508H224L172 456H0',
  'M358 524H0',
  'M358 540H0',
  'M358 556H0',
  'M358 572H224L172 624H0',
  'M358 588H240L188 640H0',
  // Bus horizontal derecho
  'M1085 492H1418',
  'M1085 508H1418',
  'M1085 524H1418',
  'M1085 540H1418',
  'M1085 556H1418',
  'M1085 572H1418',
  'M1085 588H1418',
  'M1562 492H1680L1732 440H1920',
  'M1562 508H1696L1748 456H1920',
  'M1562 524H1920',
  'M1562 540H1920',
  'M1562 556H1920',
  'M1562 572H1696L1748 624H1920',
  'M1562 588H1680L1732 640H1920',
  // Diagonales Cuadrante Superior Izquierdo
  'M860 390L730 260H560L450 150V0',
  'M876 390L750 264H580L472 156V0',
  'M892 390L770 268H605L494 158V0',
  'M835 456H690L560 326H340L220 206H0',
  'M835 438H708L578 308H360L242 190H0',
  'M835 420H726L596 290H382L264 172H0',
  'M888 188H700L600 88H280L192 0',
  'M888 168H716L616 68H304L236 0',
  'M430 468V370L320 260H140L80 320H0',
  'M410 468V385L305 280H125L65 340H0',
  // Diagonales Cuadrante Superior Derecho
  'M1060 390L1190 260H1360L1470 150V0',
  'M1044 390L1170 264H1340L1448 156V0',
  'M1028 390L1150 268H1315L1426 158V0',
  'M1085 456H1230L1360 326H1580L1700 206H1920',
  'M1085 438H1212L1342 308H1560L1678 190H1920',
  'M1085 420H1194L1324 290H1538L1656 172H1920',
  'M1032 188H1220L1320 88H1640L1728 0',
  'M1032 168H1204L1304 68H1616L1684 0',
  'M1490 468V370L1600 260H1780L1840 320H1920',
  'M1510 468V385L1615 280H1795L1855 340H1920',
  // Diagonales Cuadrante Inferior Izquierdo
  'M860 690L730 820H560L450 930V1080',
  'M876 690L750 816H580L472 924V1080',
  'M892 690L770 812H605L494 922V1080',
  'M835 624H690L560 754H340L220 874H0',
  'M835 642H708L578 772H360L242 890H0',
  'M835 660H726L596 790H382L264 908H0',
  'M888 892H700L600 992H280L192 1080',
  'M888 912H716L616 1012H304L236 1080',
  'M430 612V710L320 820H140L80 760H0',
  'M410 612V695L305 800H125L65 740H0',
  // Diagonales Cuadrante Inferior Derecho
  'M1060 690L1190 820H1360L1470 930V1080',
  'M1044 690L1170 816H1340L1448 924V1080',
  'M1028 690L1150 812H1315L1426 922V1080',
  'M1085 624H1230L1360 754H1580L1700 874H1920',
  'M1085 642H1212L1342 772H1560L1678 890H1920',
  'M1085 660H1194L1324 790H1538L1656 908H1920',
  'M1032 892H1220L1320 992H1640L1728 1080',
  'M1032 912H1204L1304 1012H1616L1684 1080',
  'M1490 612V710L1600 820H1780L1840 760H1920',
  'M1510 612V695L1615 800H1795L1855 740H1920',
].join(' ');

function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}Z`;
}

// Todas las paticas metálicas (4 QFP + 20 chips laterales/periféricos = 592 pines) en UN SOLO <path>
function buildAllPinsPath(): string {
  const parts: string[] = [];

  for (const chip of QFP_CHIPS) {
    const half = chip.size / 2;
    const x = chip.cx - half;
    const y = chip.cy - half;
    const pinLen = 14;
    const pinThick = 3;
    const margin = 14;
    const step = (chip.size - margin * 2) / Math.max(1, chip.pinsPerSide - 1);

    for (let i = 0; i < chip.pinsPerSide; i++) {
      const off = margin + i * step;
      parts.push(rectPath(x + off - pinThick / 2, y - pinLen, pinThick, pinLen));
      parts.push(rectPath(x + off - pinThick / 2, y + chip.size, pinThick, pinLen));
      parts.push(rectPath(x - pinLen, y + off - pinThick / 2, pinLen, pinThick));
      parts.push(rectPath(x + chip.size, y + off - pinThick / 2, pinLen, pinThick));
    }
  }

  for (const chip of SIDE_CHIPS) {
    const pinLen = 9;
    const pinThick = 2.6;
    const marginX = 9;
    const marginY = 8;
    const pinsHoriz = Math.max(4, Math.min(8, Math.round((chip.w - marginX * 2) / 10) + 1));
    const pinsVert = Math.max(3, Math.min(6, Math.round((chip.h - marginY * 2) / 10) + 1));
    const stepX = (chip.w - marginX * 2) / Math.max(1, pinsHoriz - 1);
    const stepY = (chip.h - marginY * 2) / Math.max(1, pinsVert - 1);

    for (let i = 0; i < pinsHoriz; i++) {
      const off = marginX + i * stepX;
      parts.push(rectPath(chip.x + off - pinThick / 2, chip.y - pinLen, pinThick, pinLen));
      parts.push(rectPath(chip.x + off - pinThick / 2, chip.y + chip.h, pinThick, pinLen));
    }
    for (let i = 0; i < pinsVert; i++) {
      const off = marginY + i * stepY;
      parts.push(rectPath(chip.x - pinLen, chip.y + off - pinThick / 2, pinLen, pinThick));
      parts.push(rectPath(chip.x + chip.w, chip.y + off - pinThick / 2, pinLen, pinThick));
    }
  }

  return parts.join('');
}

// Micro-resistencias SMD (terminales y cuerpos agrupados en 2 paths)
function buildMicroSmdPaths(): { padsD: string; bodiesD: string } {
  const pads: string[] = [];
  const bodies: string[] = [];
  for (const [rx, ry, count] of MICRO_SMD_ROWS) {
    for (let i = 0; i < count; i++) {
      const yPos = ry + i * 14;
      pads.push(rectPath(rx - 4, yPos, 4, 6));
      pads.push(rectPath(rx + 10, yPos, 4, 6));
      bodies.push(rectPath(rx, yPos, 10, 6));
    }
  }
  return { padsD: pads.join(''), bodiesD: bodies.join('') };
}

const ALL_PINS_D = buildAllPinsPath();
const MICRO_SMD_PATHS = buildMicroSmdPaths();

// Rayos eléctricos suaves y lentos (velocidades entre 60 y 98 unidades/seg)
const RAW_RAYS: readonly RayDef[] = [
  // CPU <-> QFP Superior y borde superior
  { points: [[948, 390], [948, 260]], speed: 68, tailLen: 64, gap: 420, phase: 40 },
  { points: [[972, 260], [972, 390]], speed: 64, tailLen: 62, gap: 460, phase: 260 },
  { points: [[952, 112], [952, 0]], speed: 62, tailLen: 54, gap: 410, phase: 190 },
  // CPU <-> QFP Inferior y borde inferior
  { points: [[948, 690], [948, 820]], speed: 66, tailLen: 64, gap: 440, phase: 150 },
  { points: [[972, 820], [972, 690]], speed: 62, tailLen: 62, gap: 470, phase: 380 },
  { points: [[968, 968], [968, 1080]], speed: 64, tailLen: 54, gap: 430, phase: 80 },
  // CPU <-> QFP Izquierdo -> Borde izquierdo
  { points: [[835, 524], [502, 524]], speed: 74, tailLen: 88, gap: 520, phase: 110 },
  { points: [[502, 556], [835, 556]], speed: 70, tailLen: 84, gap: 560, phase: 420 },
  { points: [[358, 540], [0, 540]], speed: 72, tailLen: 86, gap: 540, phase: 240 },
  // CPU <-> QFP Derecho -> Borde derecho
  { points: [[1085, 524], [1418, 524]], speed: 74, tailLen: 88, gap: 530, phase: 310 },
  { points: [[1418, 556], [1085, 556]], speed: 70, tailLen: 84, gap: 560, phase: 60 },
  { points: [[1562, 540], [1920, 540]], speed: 72, tailLen: 86, gap: 540, phase: 390 },
  // Arterias diagonales largas a 45° hacia las 4 esquinas
  {
    points: [[860, 390], [730, 260], [560, 260], [450, 150], [450, 0]],
    speed: 88,
    tailLen: 120,
    gap: 720,
    phase: 90,
    width: 2.3,
  },
  {
    points: [[1060, 390], [1190, 260], [1360, 260], [1470, 150], [1470, 0]],
    speed: 86,
    tailLen: 120,
    gap: 740,
    phase: 540,
    width: 2.3,
  },
  {
    points: [[860, 690], [730, 820], [560, 820], [450, 930], [450, 1080]],
    speed: 86,
    tailLen: 120,
    gap: 760,
    phase: 860,
    width: 2.3,
  },
  {
    points: [[1060, 690], [1190, 820], [1360, 820], [1470, 930], [1470, 1080]],
    speed: 88,
    tailLen: 120,
    gap: 720,
    phase: 340,
    width: 2.3,
  },
  // Arterias horizontales-diagonales exteriores
  {
    points: [[835, 456], [690, 456], [560, 326], [340, 326], [220, 206], [0, 206]],
    speed: 94,
    tailLen: 128,
    gap: 820,
    phase: 680,
  },
  {
    points: [[1085, 456], [1230, 456], [1360, 326], [1580, 326], [1700, 206], [1920, 206]],
    speed: 92,
    tailLen: 128,
    gap: 840,
    phase: 190,
  },
  {
    points: [[835, 624], [690, 624], [560, 754], [340, 754], [220, 874], [0, 874]],
    speed: 92,
    tailLen: 128,
    gap: 840,
    phase: 450,
  },
  {
    points: [[1085, 624], [1230, 624], [1360, 754], [1580, 754], [1700, 874], [1920, 874]],
    speed: 94,
    tailLen: 128,
    gap: 820,
    phase: 960,
  },
  // Retornos suaves desde bordes hacia chips QFP
  {
    points: [[192, 0], [280, 88], [600, 88], [700, 188], [888, 188]],
    speed: 84,
    tailLen: 112,
    gap: 780,
    phase: 610,
  },
  {
    points: [[1728, 1080], [1640, 992], [1320, 992], [1220, 892], [1032, 892]],
    speed: 84,
    tailLen: 112,
    gap: 780,
    phase: 220,
  },
  // Rayos laterales junto a los chips de los lados (se omiten automáticamente en pantallas estrechas)
  {
    points: [[358, 492], [240, 492], [188, 440], [0, 440]],
    speed: 74,
    tailLen: 88,
    gap: 540,
    phase: 180,
  },
  {
    points: [[0, 640], [188, 640], [240, 588], [358, 588]],
    speed: 72,
    tailLen: 88,
    gap: 580,
    phase: 470,
  },
  {
    points: [[1562, 492], [1680, 492], [1732, 440], [1920, 440]],
    speed: 74,
    tailLen: 88,
    gap: 540,
    phase: 340,
  },
  {
    points: [[1920, 640], [1732, 640], [1680, 588], [1562, 588]],
    speed: 72,
    tailLen: 88,
    gap: 580,
    phase: 110,
  },
  {
    points: [[430, 468], [430, 370], [320, 260], [140, 260], [80, 320], [0, 320]],
    speed: 80,
    tailLen: 102,
    gap: 660,
    phase: 520,
  },
  {
    points: [[0, 760], [80, 760], [140, 820], [320, 820], [430, 710], [430, 612]],
    speed: 80,
    tailLen: 102,
    gap: 660,
    phase: 230,
  },
  {
    points: [[1490, 468], [1490, 370], [1600, 260], [1780, 260], [1840, 320], [1920, 320]],
    speed: 80,
    tailLen: 102,
    gap: 660,
    phase: 140,
  },
  {
    points: [[1920, 760], [1840, 760], [1780, 820], [1600, 820], [1490, 710], [1490, 612]],
    speed: 80,
    tailLen: 102,
    gap: 660,
    phase: 410,
  },
];

const COMPILED_RAYS: readonly CompiledRay[] = RAW_RAYS.map((r) => {
  const segLengths: number[] = [];
  let totalLen = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < r.points.length; i++) {
    const [px, py] = r.points[i];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;

    if (i > 0) {
      const [prevX, prevY] = r.points[i - 1];
      const len = Math.hypot(px - prevX, py - prevY);
      segLengths.push(len);
      totalLen += len;
    }
  }

  return {
    points: r.points,
    segLengths,
    totalLen,
    speed: r.speed,
    tailLen: r.tailLen,
    cycleLen: totalLen + r.tailLen + r.gap,
    phase: r.phase,
    width: r.width ?? 2,
    minX,
    maxX,
    minY,
    maxY,
  };
});

function strokePolylineSlice(
  ctx: CanvasRenderingContext2D,
  ray: CompiledRay,
  d0: number,
  d1: number,
  scale: number,
  ox: number,
  oy: number
): [number, number] {
  ctx.beginPath();
  let started = false;
  let acc = 0;
  let tipX = 0;
  let tipY = 0;

  for (let i = 0; i < ray.segLengths.length; i++) {
    const segLen = ray.segLengths[i];
    const nextAcc = acc + segLen;

    if (nextAcc >= d0 && acc <= d1 && segLen > 0) {
      const [x1, y1] = ray.points[i];
      const [x2, y2] = ray.points[i + 1];

      const tStart = d0 > acc ? (d0 - acc) / segLen : 0;
      const tEnd = d1 < nextAcc ? (d1 - acc) / segLen : 1;

      const sx = ox + (x1 + (x2 - x1) * tStart) * scale;
      const sy = oy + (y1 + (y2 - y1) * tStart) * scale;
      const ex = ox + (x1 + (x2 - x1) * tEnd) * scale;
      const ey = oy + (y1 + (y2 - y1) * tEnd) * scale;

      if (!started) {
        ctx.moveTo(sx, sy);
        started = true;
      }
      ctx.lineTo(ex, ey);
      tipX = ex;
      tipY = ey;
    }

    acc = nextAcc;
    if (acc > d1) break;
  }

  if (started) {
    ctx.stroke();
  }
  return [tipX, tipY];
}

/**
 * Capa de fondo animada de placa madre PCB (capa más trasera de toda la web).
 * Arquitectura optimizada para 60 FPS fluidos en teléfono y escritorio:
 * - SVG 100% estático (sin filtros feGaussianBlur ni repintados por frame) con trazas y paticas unificadas.
 * - Canvas 2D ligero sin shadowBlur únicamente para los rayos eléctricos lentos y vías luminosas,
 *   con recorte de viewport (culling), DPR adaptado a móvil y pausa automática en segundo plano.
 */
export default function MotherboardBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const darkMq = window.matchMedia('(prefers-color-scheme: dark)');

    let isDark = darkMq.matches;
    let rafId = 0;
    let running = false;
    let lastTs = 0;
    let elapsed = 0;

    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let scale = 1;
    let speedMult = 1;
    let ox = 0;
    let oy = 0;
    let visMinX = 0;
    let visMaxX = BOARD_W;
    let visMinY = 0;
    let visMaxY = BOARD_H;

    const syncSize = (force: boolean) => {
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width || window.innerWidth));
      const nextH = Math.max(1, Math.round(rect.height || window.innerHeight));

      // Evita redimensionar el canvas por el salto de barra de direcciones al hacer scroll en móvil
      if (!force && nextW === vw && Math.abs(nextH - vh) < 120) {
        return;
      }

      vw = nextW;
      vh = nextH;
      const isMobile = vw < 768;
      const isTablet = vw >= 768 && vw < 1024;
      dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75);
      // En teléfono conserva la velocidad suave (1x); en PC usa punto medio fluido (~3.15x)
      speedMult = isMobile ? 1 : isTablet ? 2.1 : 3.15;

      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Exactamente igual a preserveAspectRatio="xMidYMid slice" del SVG base
      scale = Math.max(vw / BOARD_W, vh / BOARD_H);
      ox = (vw - BOARD_W * scale) / 2;
      oy = (vh - BOARD_H * scale) / 2;

      const pad = 40;
      visMinX = -ox / scale - pad;
      visMaxX = (vw - ox) / scale + pad;
      visMinY = -oy / scale - pad;
      visMaxY = (vh - oy) / scale + pad;
    };

    const renderFrame = (timeSec: number) => {
      ctx.clearRect(0, 0, vw, vh);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const haloRgb = isDark ? '0, 214, 79' : '0, 178, 66';
      const coreRgb = isDark ? '0, 214, 79' : '0, 170, 62';
      const tipColor = isDark ? '#86efac' : '#00b844';

      // 1. Rayos eléctricos lentos con estela suave (sin shadowBlur para 60 FPS constantes en móvil)
      for (let i = 0; i < COMPILED_RAYS.length; i++) {
        const ray = COMPILED_RAYS[i];

        // Recorte estricto fuera de pantalla (en móvil omite ~55-65% de las rutas)
        if (
          ray.maxX < visMinX ||
          ray.minX > visMaxX ||
          ray.maxY < visMinY ||
          ray.minY > visMaxY
        ) {
          continue;
        }

        const head = (timeSec * ray.speed * speedMult + ray.phase) % ray.cycleLen;
        const startDist = head > ray.tailLen ? head - ray.tailLen : 0;
        const endDist = head < ray.totalLen ? head : ray.totalLen;
        const activeLen = endDist - startDist;

        if (activeLen <= 2) continue;

        const fadeIn = head < 60 ? head / 60 : 1;
        const rem = ray.totalLen - startDist;
        const fadeOut = rem < 75 ? rem / 75 : 1;
        const env = fadeIn * fadeOut;
        if (env <= 0.02) continue;

        const midDist = startDist + activeLen * 0.48;
        const haloStart = startDist + activeLen * 0.22;

        // Halo suave exterior (sin blur costoso)
        ctx.strokeStyle = `rgba(${haloRgb}, ${(env * (isDark ? 0.2 : 0.16)).toFixed(3)})`;
        ctx.lineWidth = Math.max(3, ray.width * 2.7 * scale);
        strokePolylineSlice(ctx, ray, haloStart, endDist, scale, ox, oy);

        // Cola trasera atenuada
        ctx.strokeStyle = `rgba(${coreRgb}, ${(env * (isDark ? 0.34 : 0.28)).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.1, ray.width * 0.85 * scale);
        strokePolylineSlice(ctx, ray, startDist, midDist, scale, ox, oy);

        // Frente luminoso principal
        ctx.strokeStyle = `rgba(${coreRgb}, ${(env * (isDark ? 0.88 : 0.78)).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.35, ray.width * scale);
        const [tipX, tipY] = strokePolylineSlice(ctx, ray, midDist, endDist, scale, ox, oy);

        // Punta chispeante
        if (head < ray.totalLen) {
          ctx.fillStyle = tipColor;
          ctx.globalAlpha = env * (isDark ? 0.92 : 0.82);
          ctx.beginPath();
          ctx.arc(tipX, tipY, Math.max(1.5, 2.2 * scale), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      // 2. Pulso suave en las vías metálicas visibles
      for (let i = 0; i < GLOWING_VIAS.length; i++) {
        const [vx, vy, offset] = GLOWING_VIAS[i];
        if (vx < visMinX || vx > visMaxX || vy < visMinY || vy > visMaxY) continue;
        const pulse = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(timeSec * 1.15 + offset));
        const sx = ox + vx * scale;
        const sy = oy + vy * scale;
        ctx.fillStyle = `rgba(${coreRgb}, ${(pulse * (isDark ? 0.88 : 0.72)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.7, 2.7 * scale), 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Indicador de energía del procesador central
      if (978 >= visMinX && 942 <= visMaxX && 540 >= visMinY && 540 <= visMaxY) {
        const corePulse = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(timeSec * 1.1));
        ctx.strokeStyle = `rgba(${coreRgb}, ${(corePulse * 0.92).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.6, 2.4 * scale);
        ctx.beginPath();
        ctx.moveTo(ox + 942 * scale, oy + 540 * scale);
        ctx.lineTo(ox + 978 * scale, oy + 540 * scale);
        ctx.stroke();
      }
    };

    const tick = (ts: number) => {
      if (!running) return;
      if (lastTs === 0) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;

      renderFrame(elapsed);
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (reducedMotionMq.matches || document.hidden || running) return;
      running = true;
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const stop = () => {
      running = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    syncSize(true);
    if (reducedMotionMq.matches) {
      renderFrame(1.8);
    } else {
      start();
    }

    let resizeTimer = 0;
    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        syncSize(false);
        if (reducedMotionMq.matches) renderFrame(1.8);
      }, 120);
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else if (!reducedMotionMq.matches) {
        start();
      }
    };

    const onThemeChange = (e: MediaQueryListEvent) => {
      isDark = e.matches;
      if (reducedMotionMq.matches) renderFrame(1.8);
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        stop();
        renderFrame(1.8);
      } else {
        start();
      }
    };

    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    darkMq.addEventListener('change', onThemeChange);
    reducedMotionMq.addEventListener('change', onMotionChange);

    return () => {
      stop();
      if (resizeTimer) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      darkMq.removeEventListener('change', onThemeChange);
      reducedMotionMq.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="no-print pcb-backdrop-layer pointer-events-none fixed inset-x-0 top-0 z-0 overflow-hidden select-none"
    >
      {/* Capa 1: SVG 100% estático (se rasteriza una sola vez en GPU, cero costo por frame) */}
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <radialGradient id="pcbSubstrateGrad" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stopColor="var(--pcb-bg-center)" />
            <stop offset="100%" stopColor="var(--pcb-bg-edge)" />
          </radialGradient>

          <radialGradient id="pcbCpuAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--pcb-pulse)" stopOpacity="0.16" />
            <stop offset="55%" stopColor="var(--pcb-pulse)" stopOpacity="0.04" />
            <stop offset="100%" stopColor="var(--pcb-pulse)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Sustrato base */}
        <rect width="1920" height="1080" fill="url(#pcbSubstrateGrad)" />

        {/* Todas las pistas grabadas de cobre a 45° en un solo trazado */}
        <path
          d={STATIC_TRACES_D}
          fill="none"
          stroke="var(--pcb-trace)"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Aura estática sutil bajo el procesador central */}
        <ellipse cx={960} cy={540} rx={260} ry={280} fill="url(#pcbCpuAura)" />

        {/* Todas las 592 paticas metálicas (4 QFP + 20 chips laterales) en un solo trazado */}
        <path d={ALL_PINS_D} fill="var(--pcb-pin)" />

        {/* Cuerpos de los 20 chips laterales y periféricos */}
        <g>
          {SIDE_CHIPS.map((b, idx) => (
            <g key={idx}>
              <rect
                x={b.x + 3}
                y={b.y + 4}
                width={b.w}
                height={b.h}
                rx={6}
                fill="var(--pcb-shadow)"
              />
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={5}
                fill="var(--pcb-chip-body)"
                stroke="var(--pcb-chip-border)"
                strokeWidth={1.6}
              />
              <rect
                x={b.x + 6}
                y={b.y + 6}
                width={b.w - 12}
                height={b.h - 12}
                rx={3}
                fill="var(--pcb-chip-top)"
                stroke="var(--pcb-chip-highlight)"
                strokeWidth={0.85}
                strokeOpacity={0.45}
              />
              <circle
                cx={b.x + 12}
                cy={b.y + 12}
                r={2}
                fill="var(--pcb-pin)"
                opacity={0.7}
              />
            </g>
          ))}
        </g>

        {/* Condensadores cilíndricos */}
        <g>
          {CYLINDRICAL_CAPS.map(([cx, cy, r], idx) => (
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

        {/* Micro-resistencias SMD (2 trazados agrupados) */}
        <path d={MICRO_SMD_PATHS.padsD} fill="var(--pcb-pin)" opacity={0.65} />
        <path
          d={MICRO_SMD_PATHS.bodiesD}
          fill="var(--pcb-chip-body)"
          stroke="var(--pcb-chip-border)"
          strokeWidth={0.8}
        />

        {/* Matriz de vías metálicas */}
        <g>
          {CPU_SIDE_VIAS.map(([vx, vy], idx) => (
            <g key={idx}>
              <circle cx={vx} cy={vy} r={5.5} fill="var(--pcb-via-ring)" opacity={0.55} />
              <circle cx={vx} cy={vy} r={2.8} fill="var(--pcb-via-core)" />
            </g>
          ))}
        </g>

        {/* Cuatro microchips QFP satélite */}
        {QFP_CHIPS.map((chip, idx) => {
          const half = chip.size / 2;
          const x = chip.cx - half;
          const y = chip.cy - half;
          return (
            <g key={idx}>
              <rect
                x={x + 4}
                y={y + 6}
                width={chip.size}
                height={chip.size}
                rx={10}
                fill="var(--pcb-shadow)"
              />
              <rect
                x={x}
                y={y}
                width={chip.size}
                height={chip.size}
                rx={9}
                fill="var(--pcb-chip-body)"
                stroke="var(--pcb-chip-border)"
                strokeWidth={2}
              />
              <rect
                x={x + 9}
                y={y + 9}
                width={chip.size - 18}
                height={chip.size - 18}
                rx={5}
                fill="var(--pcb-chip-top)"
                stroke="var(--pcb-chip-highlight)"
                strokeWidth={1}
                strokeOpacity={0.55}
              />
              <circle cx={x + 21} cy={y + 21} r={3.2} fill="var(--pcb-pin)" opacity={0.75} />
              <g
                fill="var(--pcb-pin)"
                opacity={0.42}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fontSize={8.5}
                fontWeight={700}
                textAnchor="middle"
              >
                <text x={chip.cx} y={chip.cy - 3}>
                  {chip.labelLines[0]}
                </text>
                <text x={chip.cx} y={chip.cy + 10} fontSize={7}>
                  {chip.labelLines[1]}
                </text>
              </g>
            </g>
          );
        })}

        {/* Procesador / Socket Central */}
        <g>
          <rect
            x={844}
            y={399}
            width={244}
            height={296}
            rx={34}
            fill="var(--pcb-shadow)"
          />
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
          {[
            [882, 438],
            [1038, 438],
            [882, 642],
            [1038, 642],
          ].map(([sx, sy], idx) => (
            <circle key={idx} cx={sx} cy={sy} r={3.2} fill="var(--pcb-pin)" opacity={0.7} />
          ))}
        </g>
      </svg>

      {/* Capa 2: Canvas 2D acelerado por hardware (60 FPS en móvil, rayos lentos y suaves) */}
      <canvas
        ref={canvasRef}
        className="pcb-ray-canvas pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Viñeta suave estática */}
      <div className="pcb-vignette absolute inset-0" />
    </div>
  );
}

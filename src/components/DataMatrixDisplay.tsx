'use client';

import React, { useEffect, useState } from 'react';
import { Printer, Copy, Check, Download } from 'lucide-react';
import { printDataMatrixTag } from '@/lib/print-element';
import { useLanguage } from './LanguageProvider';

interface DataMatrixDisplayProps {
  value: string;
  label?: string;
  size?: number;
  showPrint?: boolean;
  showActions?: boolean;
  compact?: boolean;
  inline?: boolean;
}

/**
 * Renderiza un código 2D Data Matrix ECC200 (estándar ISO/IEC 16022) en SVG vectorial
 * de alto contraste sobre fondo blanco puro, compatible con escáneres láser 2D y cámara.
 */
export default function DataMatrixDisplay({
  value,
  label,
  size = 86,
  showPrint = false,
  showActions = false,
  compact = false,
  inline = false,
}: DataMatrixDisplayProps) {
  const { t } = useLanguage();
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [printing, setPrinting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!value) {
      setSvgMarkup('');
      return;
    }

    (async () => {
      try {
        const bwipjs = await import('bwip-js/browser');
        const rawSvg = bwipjs.toSVG({
          bcid: 'datamatrix',
          text: value,
          scale: 4,
          padding: 2,
          backgroundcolor: 'FFFFFF',
          barcolor: '0F172A',
        });

        // Asegura escalado responsivo y bordes nítidos para lectura 2D
        const enhancedSvg = rawSvg.replace(
          '<svg ',
          '<svg shape-rendering="crispEdges" style="width:100%;height:100%;display:block;" '
        );
        if (active) {
          setSvgMarkup(enhancedSvg);
        }
      } catch (error) {
        console.error('Error al generar Data Matrix ECC200:', error);
      }
    })();

    return () => {
      active = false;
    };
  }, [value]);

  async function handlePrintDirect() {
    if (!svgMarkup) return;
    setPrinting(true);
    try {
      await printDataMatrixTag({
        svgMarkup,
        title: label || 'DATA MATRIX ECC200',
        code: value,
      });
    } catch (error) {
      console.error('Error al imprimir Data Matrix ECC200:', error);
    } finally {
      setPrinting(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard no disponible
    }
  }

  function handleDownloadPng() {
    if (!svgMarkup) return;
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 24, 24, 432, 432);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `UniversSolder-DataMatrix-ECC200-${value}.png`;
        link.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  if (inline) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div
          className="barcode-surface shrink-0 rounded-lg border border-slate-200 p-1"
          style={{ width: size, height: size }}
          aria-label={`Data Matrix ECC200 ${value}`}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
        <div className="text-left">
          <p className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500">
            DATA MATRIX · ECC200
          </p>
          <p className="font-mono text-xs font-black text-slate-950">{value}</p>
          {label && <p className="text-[10px] font-semibold text-slate-500">{label}</p>}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center rounded-2xl border border-slate-200 bg-white ${
        compact ? 'p-2.5' : 'p-4'
      }`}
    >
      {(label || showPrint) && (
        <div
          className={`mb-2 flex w-full items-center gap-2 ${
            showPrint ? 'justify-between px-0.5' : 'justify-center'
          }`}
        >
          {label ? (
            <span className="truncate text-[11px] font-bold uppercase tracking-widest text-slate-400">
              {label}
            </span>
          ) : (
            <span />
          )}
          {showPrint && (
            <button
              type="button"
              disabled={printing || !svgMarkup}
              onClick={() => void handlePrintDirect()}
              title={t('Imprimir Data Matrix ECC200', 'Print Data Matrix ECC200')}
              aria-label={t('Imprimir Data Matrix ECC200', 'Print Data Matrix ECC200')}
              className="no-print inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:bg-snap-green-soft hover:text-snap-green-dark disabled:opacity-60"
            >
              <Printer className="h-3 w-3" />
              {printing ? '...' : t('Imprimir', 'Print')}
            </button>
          )}
        </div>
      )}

      <div className="barcode-surface flex w-full flex-col items-center justify-center rounded-xl py-2 text-center">
        <div
          style={{ width: size, height: size }}
          aria-label={`Data Matrix ECC200 ${value}`}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
        <p className="mt-1.5 font-mono text-xs font-black tracking-wide text-slate-950">
          {value}
        </p>
        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
          DATA MATRIX ECC200
        </p>
      </div>

      {showActions && (
        <div className="no-print mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={printing || !svgMarkup}
            onClick={() => void handlePrintDirect()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-60"
          >
            <Printer className="h-3.5 w-3.5" />
            {printing ? t('Preparando...', 'Preparing...') : t('Imprimir', 'Print')}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-snap-green-dark" />
                {t('Copiado', 'Copied')}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                {t('Copiar Llave', 'Copy Key')}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
          >
            <Download className="h-3.5 w-3.5" />
            {t('Descargar PNG', 'Download PNG')}
          </button>
        </div>
      )}
    </div>
  );
}

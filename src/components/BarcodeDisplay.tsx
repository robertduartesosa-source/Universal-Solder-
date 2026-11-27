'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Copy, Check, Download, Printer } from 'lucide-react';
import { printBarcodeTag } from '@/lib/print-element';
import { useLanguage } from './LanguageProvider';

interface BarcodeDisplayProps {
  value: string;
  label?: string;
  height?: number;
  width?: number;
  fontSize?: number;
  displayValue?: boolean;
  showActions?: boolean;
  showPrint?: boolean;
  compact?: boolean;
}

export default function BarcodeDisplay({
  value,
  label,
  height = 56,
  width = 2,
  fontSize = 14,
  displayValue = true,
  showActions = false,
  showPrint = false,
  compact = false,
}: BarcodeDisplayProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [printing, setPrinting] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    let active = true;
    if (!svgRef.current || !value) return;
    import('jsbarcode')
      .then((mod) => {
        if (!active || !svgRef.current) return;
        const JsBarcode = mod.default;
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          lineColor: '#0F172A',
          background: '#FFFFFF',
          width,
          height,
          displayValue,
          font: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontOptions: 'bold',
          fontSize,
          margin: compact ? 4 : 10,
        });
      })
      .catch((error) => {
        console.error('Error al renderizar código de barras Code 128:', error);
      });
    return () => {
      active = false;
    };
  }, [value, height, width, fontSize, displayValue, compact]);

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
    if (!svgRef.current) return;
    const svgData = new XMLSerializer().serializeToString(svgRef.current);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `UniversSolder-Barcode-${value}.png`;
        link.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  async function handlePrintDirect() {
    if (!svgRef.current) return;
    setPrinting(true);
    try {
      await printBarcodeTag({
        svgElement: svgRef.current,
        title: label,
        code: value,
      });
    } catch (error) {
      console.error('Error al imprimir código de barras:', error);
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div
      className={`flex flex-col items-center rounded-2xl border border-slate-200 bg-white ${
        compact ? 'p-2.5' : 'p-4'
      }`}
    >
      {(label || showPrint) && (
        <div
          className={`mb-1.5 flex w-full items-center gap-2 ${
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
              disabled={printing}
              onClick={() => void handlePrintDirect()}
              title={t('Imprimir código de barras', 'Print barcode')}
              aria-label={t('Imprimir código de barras', 'Print barcode')}
              className="no-print inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:bg-snap-green-soft hover:text-snap-green-dark disabled:opacity-60"
            >
              <Printer className="h-3 w-3" />
              {printing ? t('...', '...') : t('Imprimir', 'Print')}
            </button>
          )}
        </div>
      )}
      <div className="barcode-surface w-full overflow-x-auto text-center">
        <svg ref={svgRef} className="mx-auto max-w-full" />
      </div>
      {showActions && (
        <div className="no-print mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={printing}
            onClick={() => void handlePrintDirect()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-60"
          >
            <Printer className="h-3.5 w-3.5" />
            {printing ? t('Preparando...', 'Preparing...') : t('Imprimir', 'Print')}
          </button>
          <button
            type="button"
            onClick={handleCopy}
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

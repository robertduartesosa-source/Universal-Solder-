'use client';

import React, { useRef, useState } from 'react';
import { Printer, FileDown, PackageCheck, ShieldCheck, MapPin } from 'lucide-react';
import type { UpsShippingLabelData } from '@/types/snapfix';
import { exportElementToPdf, printElementOnly } from '@/lib/print-element';
import { useLanguage } from './LanguageProvider';
import BarcodeDisplay from './BarcodeDisplay';

interface UpsShippingLabelProps {
  label: UpsShippingLabelData;
  deviceSummary: string;
}

export default function UpsShippingLabel({
  label,
  deviceSummary,
}: UpsShippingLabelProps) {
  const labelRef = useRef<HTMLDivElement | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printingLabel, setPrintingLabel] = useState(false);
  const { t } = useLanguage();

  const sheetOptions = {
    title: `UniversSolder UPS Label ${label.orderNumber}`,
    fileName: `UniversSolder-UPS-Label-${label.orderNumber}.pdf`,
    widthIn: 4,
    heightIn: 6,
    marginIn: 0.08,
  };

  async function handlePrint() {
    if (!labelRef.current) return;
    setPrintingLabel(true);
    try {
      await printElementOnly(labelRef.current, sheetOptions);
    } catch (error) {
      console.error('Error al imprimir etiqueta UPS:', error);
    } finally {
      setPrintingLabel(false);
    }
  }

  async function handleDownloadPdf() {
    if (!labelRef.current) return;
    setDownloadingPdf(true);
    try {
      await exportElementToPdf(labelRef.current, sheetOptions);
    } catch (error) {
      console.error('Error al exportar PDF de etiqueta UPS:', error);
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Barra de acciones */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft px-4 py-3">
        <div className="flex items-center gap-2.5">
          <PackageCheck className="h-5 w-5 text-snap-green-dark" />
          <div>
            <p className="text-sm font-bold text-slate-900">
              {t(
                'Etiqueta Prepagada UPS lista (Formato 4" × 6")',
                'Prepaid UPS Label Ready (4" × 6" Format)'
              )}
            </p>
            <p className="text-xs text-slate-600">
              {t(
                'Incluye rastreo UPS y llave interna UniversSolder para escaneo automático al llegar al taller.',
                'Includes UPS tracking and internal UniversSolder barcode for instant intake scan at the workshop.'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={printingLabel}
            onClick={() => void handlePrint()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-900 transition hover:border-slate-900 disabled:opacity-60"
          >
            <Printer className="h-4 w-4" />
            {printingLabel
              ? t('Preparando...', 'Preparing...')
              : t('Imprimir Etiqueta', 'Print Label')}
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
          >
            <FileDown className="h-4 w-4" />
            {downloadingPdf
              ? t('Generando PDF...', 'Generating PDF...')
              : t('Descargar PDF', 'Download PDF')}
          </button>
        </div>
      </div>

      {/* Etiqueta Física 4x6 imprimible */}
      <div className="flex justify-center">
        <div
          ref={labelRef}
          className="print-label w-full max-w-[430px] overflow-hidden rounded-2xl border-2 border-slate-950 bg-white text-slate-950 shadow-kickoff"
        >
          {/* Header Remitente + Peso */}
          <div className="grid grid-cols-12 border-b-2 border-slate-950 p-3 text-[11px] leading-tight">
            <div className="col-span-8 pr-2">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                {t('REMITENTE:', 'FROM:')}
              </p>
              <p className="font-bold">{label.fromName}</p>
              <p>{label.fromAddress}</p>
              <p>{label.fromCityStateZip}</p>
              <p className="mt-1 text-[10px] text-slate-600">
                {t('EQUIPO:', 'ITEM:')} {deviceSummary}
              </p>
            </div>
            <div className="col-span-4 border-l border-slate-300 pl-2 text-right">
              <p className="text-lg font-black leading-none">{label.weightLbs.toFixed(1)} LBS</p>
              <p className="mt-1 text-[10px] font-bold">{t('1 DE 1', '1 OF 1')}</p>
              <p className="mt-2 inline-block rounded bg-slate-950 px-1.5 py-0.5 text-[9px] font-bold text-white">
                {t('PREPAGADO', 'PREPAID')}
              </p>
            </div>
          </div>

          {/* SHIP TO: SnapFix Workshop */}
          <div className="border-b-4 border-slate-950 px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  {t('DESTINO TALLER:', 'SHIP TO:')}
                </p>
                <p className="mt-0.5 text-base font-black tracking-tight">
                  {label.toFacilityName}
                </p>
                <p className="text-xs font-semibold">{label.toAddress}</p>
                <p className="text-sm font-black">{label.toCityStateZip}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                  <MapPin className="h-3 w-3" />
                  {t('RECEPCIÓN · TALLER OFICIAL', 'RECEIVING DOCK · OFFICIAL WORKSHOP')}
                </p>
              </div>
              <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-slate-950 bg-slate-950 text-white">
                <span className="text-base font-black leading-none">UPS</span>
                <span className="text-[8px] font-bold tracking-widest text-snap-green">
                  GROUND
                </span>
              </div>
            </div>
          </div>

          {/* Banda de Ruteo UPS */}
          <div className="grid grid-cols-12 border-b-2 border-slate-950">
            <div className="col-span-4 flex flex-col items-center justify-center border-r-2 border-slate-950 bg-slate-50 p-2">
              <span className="text-[9px] font-bold uppercase text-slate-500">
                MAXICODE / HUB
              </span>
              <div className="mt-1 grid grid-cols-4 gap-0.5">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-2 w-2 rounded-[1px] ${
                      idx % 3 === 0 || idx === 5 || idx === 10
                        ? 'bg-slate-950'
                        : 'bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="col-span-8 flex flex-col justify-center px-3 py-2">
              <p className="text-2xl font-black tracking-tight">{label.upsRoutingCode}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                {label.serviceLevel} ·{' '}
                {t('ELECTRÓNICA ASEGURADA', 'INSURED ELECTRONICS')}
              </p>
            </div>
          </div>

          {/* Código de Barras Principal UPS Tracking */}
          <div className="border-b-4 border-slate-950 px-3 py-2.5">
            <p className="mb-1 text-center text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
              {t('GUÍA UPS #:', 'UPS TRACKING #:')} {label.upsTrackingNumber}
            </p>
            <BarcodeDisplay
              value={label.upsTrackingNumber}
              height={54}
              width={1.55}
              fontSize={12}
              displayValue={false}
              compact
            />
          </div>

          {/* Bloque Integrado: Llave Maestra Interna SnapFix */}
          <div className="bg-slate-50 px-3 py-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950">
                <ShieldCheck className="h-3 w-3" />
                {t('LLAVE INTERNA DE RECEPCIÓN UNIVERSSOLDER', 'UNIVERSSOLDER INTERNAL INTAKE KEY')}
              </span>
              <span className="font-mono text-xs font-extrabold text-slate-900">
                {label.orderNumber}
              </span>
            </div>
            <BarcodeDisplay
              value={label.barcodeId}
              height={46}
              width={1.8}
              fontSize={13}
              displayValue
              compact
            />
            <p className="mt-1.5 text-center text-[10px] font-medium text-slate-500">
              {t(
                `Escanear en recepción ${label.toFacilityName} para actualizar automáticamente a etapa 2.`,
                `Scan at ${label.toFacilityName} intake desk to automatically advance to Stage 2.`
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

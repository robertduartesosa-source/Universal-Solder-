'use client';

import React, { useRef, useState } from 'react';
import {
  Receipt,
  ShieldCheck,
  ShieldAlert,
  FileDown,
  Printer,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import BarcodeDisplay from './BarcodeDisplay';
import DataMatrixDisplay from './DataMatrixDisplay';
import { exportElementToPdf, printElementOnly } from '@/lib/print-element';
import { localizeDiagnosticForDisplay } from '@/lib/repair-plan';
import { DEFAULT_WORKSHOP_ADDRESS, formatWorkshopCityStateZip } from '@/lib/ups';
import {
  SALES_TAX_RATE,
  calculateOrderPaymentBreakdown,
  computeWarrantyState,
  formatUsd,
  getLocalizedPaymentMethod,
  getLocalizedWarrantyTerms,
  resolveOrderReceipt,
} from '@/lib/warranty';
import { getDisplayTechnicianName } from '@/lib/stages';
import type { RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface OrderReceiptAndWarrantyProps {
  order: RepairOrder;
  workshopAddress?: WorkshopAddress;
}

function formatDateShort(iso?: string, locale: 'es' | 'en' = 'es'): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function OrderReceiptAndWarranty({
  order,
  workshopAddress = DEFAULT_WORKSHOP_ADDRESS,
}: OrderReceiptAndWarrantyProps) {
  const { locale, t } = useLanguage();
  const receiptRef = useRef<HTMLDivElement | null>(null);
  const warrantyRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState<'receipt' | 'warranty' | null>(null);
  const [printing, setPrinting] = useState<'receipt' | 'warranty' | null>(null);

  const warranty = computeWarrantyState(order);
  const receipt = resolveOrderReceipt(order);
  const breakdown = calculateOrderPaymentBreakdown(order);
  const taxPercentLabel = Math.round((breakdown.taxRate ?? SALES_TAX_RATE) * 100);
  const repairCostUsd = breakdown.repairCostUsd;
  const travelFeeUsd = breakdown.travelFeeUsd;
  const subtotalUsd = breakdown.subtotalUsd;
  const taxAmountUsd = breakdown.taxAmountUsd;
  const totalUsd = breakdown.totalUsd;
  const servicedBy = receipt.collectedByName || getDisplayTechnicianName(order);
  const cityStateZip = formatWorkshopCityStateZip(workshopAddress);

  function getSheetOptions(kind: 'receipt' | 'warranty') {
    return kind === 'warranty'
      ? {
          title: `UniversSolder Warranty ${warranty.warrantyCode}`,
          fileName: `UniversSolder-Warranty-${warranty.warrantyCode}.pdf`,
          widthIn: 4,
          heightIn: 5.5,
          marginIn: 0.1,
        }
      : {
          title: `UniversSolder Receipt ${receipt.receiptNumber}`,
          fileName: `UniversSolder-Receipt-${receipt.receiptNumber}.pdf`,
          widthIn: 4.2,
          heightIn: 7.6,
          marginIn: 0.1,
        };
  }

  async function handlePrint(kind: 'receipt' | 'warranty') {
    const target = kind === 'receipt' ? receiptRef.current : warrantyRef.current;
    if (!target) return;
    setPrinting(kind);
    try {
      await printElementOnly(target, getSheetOptions(kind));
    } catch (error) {
      console.error('Error imprimiendo documento:', error);
    } finally {
      setPrinting(null);
    }
  }

  async function downloadPdf(kind: 'receipt' | 'warranty') {
    const target = kind === 'receipt' ? receiptRef.current : warrantyRef.current;
    if (!target) return;
    setDownloading(kind);
    try {
      await exportElementToPdf(target, getSheetOptions(kind));
    } catch (error) {
      console.error('Error exportando PDF:', error);
    } finally {
      setDownloading(null);
    }
  }

  const warrantyBadge =
    warranty.status === 'ACTIVE'
      ? {
          label: t(
            `VIGENTE (${warranty.daysRemaining} d restantes)`,
            `ACTIVE (${warranty.daysRemaining}d left)`
          ),
          cls: 'bg-snap-green text-slate-950',
          Icon: CheckCircle2,
        }
      : warranty.status === 'PENDING_ACTIVATION'
        ? {
            label: t(
              `ASIGNADA (${warranty.durationDays} d al entregar)`,
              `ASSIGNED (${warranty.durationDays}d on delivery)`
            ),
            cls: 'bg-amber-100 text-amber-900',
            Icon: Clock,
          }
        : warranty.status === 'VOID'
          ? {
              label: t('ANULADA', 'VOID'),
              cls: 'bg-red-600 text-white',
              Icon: XCircle,
            }
          : {
              label: t('VENCIDA', 'EXPIRED'),
              cls: 'bg-red-100 text-red-800',
              Icon: ShieldAlert,
            };

  const StatusIcon = warrantyBadge.Icon;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* ==================== 1. RECIBO DE PAGO ==================== */}
      <div className="space-y-3">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <Receipt className="h-4 w-4 text-snap-green-dark" />
            {t('Recibo de Pago', 'Payment Receipt')}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={printing === 'receipt'}
              onClick={() => void handlePrint('receipt')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:border-slate-900 disabled:opacity-60"
            >
              <Printer className="h-3.5 w-3.5" />
              {printing === 'receipt'
                ? t('Preparando...', 'Preparing...')
                : t('Imprimir para Cliente', 'Print for Client')}
            </button>
            <button
              type="button"
              disabled={downloading === 'receipt'}
              onClick={() => void downloadPdf('receipt')}
              className="inline-flex items-center gap-1 rounded-xl bg-snap-green px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {downloading === 'receipt' ? '...' : 'PDF'}
            </button>
          </div>
        </div>

        <div
          ref={receiptRef}
          className="print-label overflow-hidden rounded-2xl border-2 border-slate-950 bg-white text-slate-950 shadow-kickoff"
        >
          {/* Header taller */}
          <div className="flex items-start justify-between gap-3 border-b-2 border-slate-950 bg-slate-950 px-4 py-3 text-white">
            <div>
              <p className="text-sm font-black tracking-tight text-white">
                {/^univers\s*solder$/i.test(workshopAddress.facilityName.trim()) ? (
                  <>
                    <span className="text-white">Univers</span>
                    <span className="text-snap-green">Solder</span>
                  </>
                ) : (
                  <span className="text-snap-green">{workshopAddress.facilityName}</span>
                )}
              </p>
              <p className="text-[10px] text-slate-300">
                {workshopAddress.streetAddress} · {cityStateZip}
              </p>
              {workshopAddress.phone && (
                <p className="text-[10px] text-slate-300">{workshopAddress.phone}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                {t('RECIBO OFICIAL', 'OFFICIAL RECEIPT')}
              </p>
              <p className="font-mono text-xs font-black text-white">
                {receipt.receiptNumber}
              </p>
            </div>
          </div>

          {/* Datos cliente y fecha */}
          <div className="grid grid-cols-2 gap-3 border-b border-slate-200 px-4 py-3 text-[11px]">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                {t('CLIENTE', 'CLIENT')}
              </p>
              <p className="font-extrabold text-slate-950">{order.customerName}</p>
              <p className="truncate text-[10px] text-slate-600">{order.customerEmail}</p>
              {order.customerPhone && (
                <p className="text-[10px] text-slate-600">{order.customerPhone}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                {t('ORDEN / FECHA', 'ORDER / DATE')}
              </p>
              <p className="font-mono font-extrabold text-slate-950">{order.orderNumber}</p>
              <p className="text-[10px] text-slate-600">
                {formatDateShort(receipt.paidAt || receipt.issuedAt, locale)}
              </p>
              <span
                className={`mt-1 inline-block rounded px-2 py-0.5 text-[9px] font-black uppercase ${
                  receipt.status === 'PAID'
                    ? 'bg-snap-green text-slate-950'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {receipt.status === 'PAID'
                  ? t('PAGADO', 'PAID')
                  : t('PENDIENTE DE PAGO', 'PAYMENT PENDING')}
              </span>
            </div>
          </div>

          {/* Detalle del servicio */}
          <div className="border-b border-slate-200 px-4 py-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-extrabold text-slate-950">
                  {order.device.brand} {order.device.model}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {localizeDiagnosticForDisplay(order.diagnostic, locale, order.device).suspectedFault}
                </p>
                {order.device.serialNumber && (
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                    S/N: {order.device.serialNumber}
                  </p>
                )}
                {servicedBy && (
                  <p className="mt-0.5 text-[10px] font-semibold text-slate-600">
                    {t('Técnico:', 'Technician:')} {servicedBy}
                  </p>
                )}
              </div>
              <p className="shrink-0 font-mono text-base font-black text-slate-950">
                ${formatUsd(totalUsd)} USD
              </p>
            </div>
          </div>

          {/* Desglose de pago (Arreglo + Viaje + Taxes 7% = Total) y garantía */}
          <div className="space-y-1.5 border-b border-slate-200 bg-slate-50 px-4 py-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                {t('Costo del arreglo:', 'Repair cost:')}
              </span>
              <span className="font-mono font-bold text-slate-900">
                ${formatUsd(repairCostUsd)} USD
              </span>
            </div>
            {(travelFeeUsd > 0 || order.fulfillmentMethod === 'LOCAL_PICKUP') && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {t('Costo de viaje:', 'Travel fee:')}
                </span>
                <span className="font-mono font-bold text-slate-900">
                  ${formatUsd(travelFeeUsd)} USD
                </span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-slate-200 pt-1">
              <span className="font-semibold text-slate-700">
                {t('Subtotal:', 'Subtotal:')}
              </span>
              <span className="font-mono font-bold text-slate-900">
                ${formatUsd(subtotalUsd)} USD
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                {t(`Taxes (${taxPercentLabel}%):`, `Sales Tax (${taxPercentLabel}%):`)}
              </span>
              <span className="font-mono font-bold text-slate-900">
                ${formatUsd(taxAmountUsd)} USD
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-300 pt-2 text-sm font-black text-slate-950">
              <span>{receipt.status === 'PAID' ? t('TOTAL PAGADO', 'TOTAL PAID') : t('TOTAL', 'TOTAL')}</span>
              <span className="font-mono">${formatUsd(totalUsd)} USD</span>
            </div>

            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-600">{t('Método de pago:', 'Payment method:')}</span>
              <span className="font-bold text-slate-900">
                {getLocalizedPaymentMethod(receipt.paymentMethod, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">{t('Garantía asignada:', 'Assigned warranty:')}</span>
              <span className="font-bold text-slate-900">
                {warranty.durationDays > 0
                  ? `${warranty.durationDays} ${t('días', 'days')}`
                  : t('Sin garantía', 'No warranty')}{' '}
                · <span className="font-mono">{warranty.warrantyCode}</span>
              </span>
            </div>
            {receipt.deliveryNotes && (
              <p className="pt-1 text-[10px] italic text-slate-600">
                {t('Nota:', 'Note:')} {receipt.deliveryNotes}
              </p>
            )}
          </div>

          {/* Espacio de Firma del Cliente para Confirmación de Entrega (en recibo imprimible) */}
          <div className="bg-white px-4 py-3 text-[10px]">
            <p className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500">
              {t(
                'CONFIRMACIÓN DE ENTREGA · FIRMA DEL CLIENTE',
                'DELIVERY CONFIRMATION · CLIENT SIGNATURE'
              )}
            </p>
            <p className="mt-1 text-[9.5px] leading-snug text-slate-600">
              {t(
                'Confirmo que recibí mi dispositivo reparado y probado conforme al servicio acordado.',
                'I confirm that I received my repaired and tested device in accordance with the agreed service.'
              )}
            </p>

            {/* Recuadro amplio y limpio para firmar con pluma al entregar */}
            <div className="mt-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 pb-2 pt-11">
              <div className="flex items-end gap-1.5 border-b border-slate-900 pb-0.5">
                <span className="font-mono text-xs font-black text-slate-900">X</span>
                <span className="flex-1" />
              </div>
              <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-600">
                <span className="font-bold text-slate-900">
                  {t('Firma:', 'Signature:')} {receipt.clientSignedName || order.customerName}
                </span>
                <span>
                  {t('Fecha:', 'Date:')}{' '}
                  {formatDateShort(receipt.paidAt || receipt.issuedAt, locale)}
                </span>
              </div>
            </div>

            <p className="mt-2 border-t border-slate-200 pt-1.5 text-center text-[9px] font-semibold text-slate-500">
              {t(
                `Copia imprimible para el cliente · Versión digital archivada (${receipt.receiptNumber})`,
                `Printable client copy · Digital copy archived (${receipt.receiptNumber})`
              )}
            </p>
          </div>
        </div>
      </div>

      {/* ==================== 2. ETIQUETA DE GARANTÍA + CÓDIGO DE BARRAS APARTE ==================== */}
      <div className="space-y-3">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <ShieldCheck className="h-4 w-4 text-snap-green-dark" />
            {t('Etiqueta y Código de Garantía', 'Warranty Label & Barcode')}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={printing === 'warranty'}
              onClick={() => void handlePrint('warranty')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:border-slate-900 disabled:opacity-60"
            >
              <Printer className="h-3.5 w-3.5" />
              {printing === 'warranty'
                ? t('Preparando...', 'Preparing...')
                : t('Imprimir', 'Print')}
            </button>
            <button
              type="button"
              disabled={downloading === 'warranty'}
              onClick={() => void downloadPdf('warranty')}
              className="inline-flex items-center gap-1 rounded-xl bg-snap-green px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {downloading === 'warranty' ? '...' : 'PDF'}
            </button>
          </div>
        </div>

        <div
          ref={warrantyRef}
          className="print-label overflow-hidden rounded-2xl border-2 border-slate-950 bg-white text-slate-950 shadow-kickoff"
        >
          {/* Encabezado sello de garantía */}
          <div className="flex items-center justify-between gap-2 border-b-2 border-slate-950 bg-slate-950 px-4 py-2.5 text-white">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-snap-green" />
              <span className="text-xs font-black uppercase tracking-wider text-snap-green">
                {t('ETIQUETA DE GARANTÍA', 'WARRANTY SEAL')}
              </span>
            </div>
            <span className="font-mono text-[11px] font-bold text-slate-200">
              {order.orderNumber}
            </span>
          </div>

          {/* Período y estado de garantía */}
          <div className="border-b-2 border-slate-950 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {t('COBERTURA ASIGNADA', 'ASSIGNED COVERAGE')}
                </p>
                <p className="text-xl font-black tracking-tight text-slate-950">
                  {warranty.durationDays > 0
                    ? `${warranty.durationDays} ${t('DÍAS DE GARANTÍA', 'DAYS WARRANTY')}`
                    : t('SIN GARANTÍA', 'NO WARRANTY')}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${warrantyBadge.cls}`}
              >
                <StatusIcon className="h-3 w-3" />
                {warrantyBadge.label}
              </span>
            </div>

            <p className="mt-2 text-xs font-extrabold text-slate-950">
              {order.device.brand} {order.device.model}
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2 text-[10px] text-slate-600">
              <div>
                <span className="font-bold text-slate-900">{t('Inicio:', 'Start:')}</span>{' '}
                {warranty.startsAt
                  ? formatDateShort(warranty.startsAt, locale)
                  : t('Al entregar', 'On delivery')}
              </div>
              <div className="text-right">
                <span className="font-bold text-slate-900">{t('Vence:', 'Expires:')}</span>{' '}
                {warranty.expiresAt
                  ? formatDateShort(warranty.expiresAt, locale)
                  : `${warranty.durationDays} ${t('días', 'days')}`}
              </div>
            </div>
            <p className="mt-2 text-[10px] leading-snug text-slate-600">
              {getLocalizedWarrantyTerms(warranty.terms, locale)}
            </p>
          </div>

          {/* Código de Barras Exclusivo de Garantía (WAR-YYYY-NNNNN) + Data Matrix ECC200 */}
          <div className="space-y-2.5 bg-slate-50 px-3 py-3">
            <p className="text-center text-[10px] font-extrabold uppercase tracking-widest text-slate-700">
              {t('CÓDIGO DE BARRAS DE GARANTÍA', 'WARRANTY VERIFICATION BARCODE')}
            </p>
            <BarcodeDisplay
              value={warranty.warrantyCode}
              height={48}
              width={1.85}
              fontSize={13}
              displayValue
              compact
            />
            <DataMatrixDisplay
              value={warranty.warrantyCode}
              label={t('Garantía · Escaneo 2D', 'Warranty · 2D Scan')}
              size={62}
              inline
            />
            <p className="text-center text-[10px] font-semibold text-slate-500">
              {t(
                'Escanear en taller para validar vigencia de garantía y estado de la orden.',
                'Scan at workshop to verify warranty status and order details.'
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

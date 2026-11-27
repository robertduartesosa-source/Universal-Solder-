'use client';

import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileDown,
  FileText,
  Printer,
} from 'lucide-react';
import { exportElementToPdf, printElementOnly } from '@/lib/print-element';
import { localizeDiagnosticForDisplay } from '@/lib/repair-plan';
import { getCategoryLabel, getDisplayTechnicianName } from '@/lib/stages';
import { DEFAULT_WORKSHOP_ADDRESS, formatWorkshopCityStateZip } from '@/lib/ups';
import { useLanguage } from './LanguageProvider';
import BarcodeDisplay from './BarcodeDisplay';
import type { LocalPickupAddress, RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface LocalPickupVoucherProps {
  order: RepairOrder;
  workshopAddress?: WorkshopAddress;
  /** Cuando es true, se muestra colapsado y se despliega al pulsar el botón PDF */
  collapsible?: boolean;
  defaultExpanded?: boolean;
}

function formatAddr(addr: LocalPickupAddress): string {
  return `${addr.streetAddress}, ${addr.city}, ${addr.state} ${addr.zipCode}`;
}

function formatDateNow(iso?: string, locale: 'es' | 'en' = 'es'): string {
  try {
    const target = iso ? new Date(iso) : new Date();
    return target.toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Comprobante de Recolección Local imprimible y descargable en PDF con la información
 * del equipo, direcciones, datos completos de quien entrega (cliente) y quien recoge
 * (técnico/taller), y espacio dedicado para ambas firmas físicas.
 */
export default function LocalPickupVoucher({
  order,
  workshopAddress = DEFAULT_WORKSHOP_ADDRESS,
  collapsible = false,
  defaultExpanded = false,
}: LocalPickupVoucherProps) {
  const { locale, t } = useLanguage();
  const voucherRef = useRef<HTMLDivElement | null>(null);
  const [printing, setPrinting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [expanded, setExpanded] = useState<boolean>(!collapsible || defaultExpanded);

  const localPickup = order.localPickup;
  if (order.fulfillmentMethod !== 'LOCAL_PICKUP' || !localPickup) {
    return null;
  }

  const localizedDiag = localizeDiagnosticForDisplay(order.diagnostic, locale, order.device);
  const repairPrice = order.quote.finalPriceUsd ?? order.quote.minPriceUsd ?? 0;
  const pickupFee = localPickup.feeUsd ?? 0;
  const collectorName =
    getDisplayTechnicianName(order) ||
    localPickup.technicianAcceptedByName ||
    t('Técnico Asignado UniversSolder', 'Assigned UniversSolder Technician');

  const sheetOptions = {
    title: `UniversSolder Pickup Voucher ${order.orderNumber}`,
    fileName: `UniversSolder-Comprobante-Recoleccion-${order.orderNumber}.pdf`,
    widthIn: 8.5,
    heightIn: 11,
    marginIn: 0.35,
  };

  async function handlePrint() {
    if (!voucherRef.current) return;
    setPrinting(true);
    try {
      await printElementOnly(voucherRef.current, sheetOptions);
    } catch (error) {
      console.error('Error imprimiendo comprobante de recolección:', error);
    } finally {
      setPrinting(false);
    }
  }

  async function handleDownloadPdf() {
    if (!voucherRef.current) return;
    setDownloading(true);
    try {
      await exportElementToPdf(voucherRef.current, sheetOptions);
    } catch (error) {
      console.error('Error descargando PDF de comprobante:', error);
    } finally {
      setDownloading(false);
    }
  }

  const isOpen = !collapsible || expanded;

  return (
    <div
      className={
        collapsible
          ? 'space-y-3 rounded-2xl border border-snap-green-border bg-slate-50 p-4'
          : 'space-y-3'
      }
    >
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <ClipboardCheck className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t(
                'Comprobante de Recolección Local (con Firmas)',
                'Local Pickup Handover Voucher (with Signatures)'
              )}
            </p>
            {collapsible && (
              <p className="text-[11px] text-slate-500">
                {t(
                  'Toca el botón PDF para desplegar, imprimir o descargar el comprobante de recolección.',
                  'Tap the PDF button to expand, print, or download the pickup handover voucher.'
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isOpen && (
            <>
              <button
                type="button"
                disabled={printing}
                onClick={() => void handlePrint()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-slate-900 disabled:opacity-60"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {printing
                    ? t('Preparando...', 'Preparing...')
                    : t('Imprimir', 'Print')}
                </span>
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <FileDown className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {downloading ? '...' : t('Descargar PDF', 'Download PDF')}
                </span>
              </button>
            </>
          )}
          {collapsible && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                expanded
                  ? 'border border-slate-300 bg-white text-slate-800 hover:border-slate-900'
                  : 'bg-snap-green text-slate-950 shadow-sm hover:bg-snap-green-dark hover:text-white'
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span>
                {expanded
                  ? t('Ocultar PDF', 'Hide PDF')
                  : t('Ver Comprobante PDF', 'View PDF Voucher')}
              </span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Superficie imprimible en blanco puro + tinta negra (desplegable cuando collapsible=true) */}
      {isOpen && (
      <div
        ref={voucherRef}
        className="print-label overflow-hidden rounded-2xl border-2 border-slate-950 bg-white text-slate-950 shadow-kickoff"
      >
        {/* Encabezado oficial */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 px-5 py-4 text-white">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-snap-green">
              {/^univers\s*solder$/i.test(workshopAddress.facilityName.trim()) ? (
                <span className="normal-case tracking-tight">
                  <span className="text-white">Univers</span>
                  <span className="text-snap-green">Solder</span>
                </span>
              ) : (
                workshopAddress.facilityName
              )}{' '}
              · {t('CUSTODIA DE RECOLECCIÓN LOCAL', 'LOCAL PICKUP CUSTODY')}
            </p>
            <h3 className="mt-0.5 text-lg font-black tracking-tight text-white">
              {t('COMPROBANTE DE RECOLECCIÓN', 'PICKUP HANDOVER RECEIPT')}
            </h3>
            <p className="text-[11px] text-slate-300">
              {workshopAddress.streetAddress}, {formatWorkshopCityStateZip(workshopAddress)}
              {workshopAddress.phone ? ` · ${workshopAddress.phone}` : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t('Número de Orden', 'Order Number')}
            </p>
            <p className="font-mono text-base font-black text-snap-green">
              {order.orderNumber}
            </p>
            <p className="text-[10px] text-slate-300">
              {t('Emitido:', 'Issued:')}{' '}
              {formatDateNow(localPickup.clientAcceptedAt || order.updatedAt, locale)}
            </p>
          </div>
        </div>

        {/* Código de barras + Datos del Equipo */}
        <div className="grid gap-4 border-b border-slate-200 px-5 py-4 sm:grid-cols-12 sm:items-center">
          <div className="space-y-1 text-xs sm:col-span-7">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              {t('Dispositivo y Servicio Acordado', 'Device & Agreed Service')}
            </p>
            <p className="text-sm font-black text-slate-950">
              {order.device.brand} {order.device.model}{' '}
              <span className="text-xs font-bold text-slate-600">
                ({getCategoryLabel(order.device.category, locale)})
              </span>
            </p>
            {order.device.serialNumber && (
              <p className="font-mono text-[11px] font-bold text-slate-700">
                S/N: {order.device.serialNumber}
              </p>
            )}
            <p className="text-[11px] text-slate-700">
              <strong>{t('Diagnóstico:', 'Diagnosis:')}</strong>{' '}
              {localizedDiag.suspectedFault}
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
              <span>
                <strong>{t('Reparación aprobada:', 'Approved repair:')}</strong> ${repairPrice} USD
              </span>
              <span>
                <strong>{t('Recogida y Entrega Local:', 'Local Pickup & Delivery:')}</strong> $
                {pickupFee} USD
              </span>
            </div>
            <p className="text-[10px] text-slate-500">
              {t(
                '* La factura final incluirá impuestos aplicables (taxes), servicio y recogida/entrega.',
                '* Final invoice will include applicable taxes, repair service, and pickup/delivery.'
              )}
            </p>
          </div>

          <div className="sm:col-span-5">
            <BarcodeDisplay
              value={order.barcodeId}
              label={t('Código de Orden', 'Order Barcode')}
              height={42}
              width={1.6}
              compact
            />
          </div>
        </div>

        {/* Direcciones de Recogida y Entrega */}
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-xs sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              {t('1. Dirección de Recogida', '1. Pickup Address')}
            </p>
            <p className="mt-1 font-bold text-slate-950">
              {formatAddr(localPickup.pickupAddress)}
            </p>
            {localPickup.pickupAddress.referenceNotes && (
              <p className="mt-0.5 text-[11px] text-slate-600">
                {localPickup.pickupAddress.referenceNotes}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              {t('2. Dirección de Entrega de Regreso', '2. Return Delivery Address')}
            </p>
            <p className="mt-1 font-bold text-slate-950">
              {formatAddr(localPickup.deliveryAddress)}
            </p>
            {localPickup.sameAddress ? (
              <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
                {t('Misma dirección de recogida', 'Same as pickup address')}
              </p>
            ) : (
              localPickup.deliveryAddress.referenceNotes && (
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {localPickup.deliveryAddress.referenceNotes}
                </p>
              )
            )}
          </div>
        </div>

        {/* Estado físico y accesorios al momento de recoger */}
        <div className="border-b border-slate-200 px-5 py-3 text-[11px]">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            {t(
              'Verificación al Momento de la Recolección',
              'Handover Condition Checklist'
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 font-semibold text-slate-800">
            <span>☐ {t('Equipo revisado físicamente', 'Device physically inspected')}</span>
            <span>☐ {t('Incluye cargador / cable', 'Includes charger / cable')}</span>
            <span>☐ {t('Incluye funda / accesorios', 'Includes case / accessories')}</span>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-700">
            <strong>{t('Observaciones / Accesorios:', 'Notes / Accessories:')}</strong>{' '}
            ____________________________________________________________________
          </p>
        </div>

        {/* BLOQUE DE QUIEN ENTREGÓ Y QUIEN RECOGIÓ CON ESPACIOS PARA FIRMA */}
        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          {/* Quien Entregó (Cliente) */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-4 text-xs">
            <div className="space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {t('ENTREGADO POR (CLIENTE)', 'HANDED OVER BY (CLIENT)')}
              </p>
              <p className="text-sm font-black text-slate-950">{order.customerName}</p>
              <p className="text-[11px] text-slate-700">
                <strong>{t('Correo:', 'Email:')}</strong> {order.customerEmail}
              </p>
              <p className="text-[11px] text-slate-700">
                <strong>{t('Teléfono:', 'Phone:')}</strong>{' '}
                {order.customerPhone || '________________'}
              </p>
              <p className="pt-1 text-[11px] text-slate-700">
                <strong>{t('Fecha y hora:', 'Date & time:')}</strong>{' '}
                ____ / ____ / 202__ · ____:____
              </p>
            </div>

            <div className="mt-6">
              <div className="h-14 border-b-2 border-slate-950" />
              <p className="mt-1.5 text-center text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                {t('Firma de Quien Entrega (Cliente)', 'Signature · Handed Over By (Client)')}
              </p>
            </div>
          </div>

          {/* Quien Recogió (Técnico / Personal UniversSolder) */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-4 text-xs">
            <div className="space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {t('RECOGIDO POR (TÉCNICO / TALLER)', 'PICKED UP BY (TECHNICIAN / WORKSHOP)')}
              </p>
              <p className="text-sm font-black text-slate-950">{collectorName}</p>
              <p className="text-[11px] text-slate-700">
                <strong>{t('Taller:', 'Workshop:')}</strong> {workshopAddress.facilityName}
              </p>
              <p className="text-[11px] text-slate-700">
                <strong>{t('Teléfono:', 'Phone:')}</strong>{' '}
                {workshopAddress.phone || '________________'}
              </p>
              <p className="pt-1 text-[11px] text-slate-700">
                <strong>{t('Fecha y hora:', 'Date & time:')}</strong>{' '}
                ____ / ____ / 202__ · ____:____
              </p>
            </div>

            <div className="mt-6">
              <div className="h-14 border-b-2 border-slate-950" />
              <p className="mt-1.5 text-center text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                {t('Firma de Quien Recoge (Técnico)', 'Signature · Picked Up By (Technician)')}
              </p>
            </div>
          </div>
        </div>

        {/* Pie de custodia */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-center text-[10px] text-slate-600">
          {t(
            'Al firmar, ambas partes confirman la entrega y recolección del dispositivo descrito para su traslado al taller UniversSolder y servicio técnico autorizado.',
            'By signing, both parties confirm handover and pickup of the described device for transport to UniversSolder workshop and authorized repair service.'
          )}
        </div>
      </div>
      )}
    </div>
  );
}

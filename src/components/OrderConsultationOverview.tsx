'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cpu,
  DollarSign,
  Eye,
  Mail,
  MapPin,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  User as UserIcon,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  getCategoryLabel,
  getDisplayTechnicianName,
  getStageProgress,
} from '@/lib/stages';
import { localizeDiagnosticForDisplay, localizeEstimatedDays } from '@/lib/repair-plan';
import { formatWorkshopCityStateZip } from '@/lib/ups';
import {
  calculateOrderPaymentBreakdown,
  computeWarrantyState,
  formatUsd,
  resolveOrderReceipt,
} from '@/lib/warranty';
import { useLanguage } from './LanguageProvider';
import RepairBeforeAfterGallery from './RepairBeforeAfterGallery';
import type { RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface OrderConsultationOverviewProps {
  order: RepairOrder;
  workshopAddress: WorkshopAddress;
  defaultExpanded?: boolean;
}

export default function OrderConsultationOverview({
  order,
  workshopAddress,
  defaultExpanded = false,
}: OrderConsultationOverviewProps) {
  const { locale, t } = useLanguage();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const stageProgress = getStageProgress(order.currentStage, order.fulfillmentMethod);
  const breakdown = calculateOrderPaymentBreakdown(order);
  const receipt = resolveOrderReceipt(order);
  const warranty = computeWarrantyState(order);
  const techName = getDisplayTechnicianName(order);
  const localizedDiag = localizeDiagnosticForDisplay(order.diagnostic, locale, order.device);
  const repairSteps = Array.isArray(localizedDiag.repairPlan)
    ? localizedDiag.repairPlan
    : [];

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <Eye className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t('Información Completa de la Orden (Consulta)', 'Complete Order Details (Lookup)')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t(
                'Contacto del cliente, etapa actual, logística, diagnóstico, precios, fotos y garantía.',
                'Client contact, current stage, logistics, diagnosis, pricing, photos, and warranty.'
              )}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700">
          {expanded ? t('Ocultar ficha', 'Hide details') : t('Ver ficha completa', 'View full details')}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 text-xs">
          {/* Bloque 1: Cliente + Estado/Técnico + Pago */}
          <div className="grid gap-3 md:grid-cols-3">
            {/* Cliente */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {t('Cliente y Contacto', 'Client & Contact')}
              </p>
              <p className="flex items-center gap-1.5 font-extrabold text-slate-950">
                <UserIcon className="h-3.5 w-3.5 text-snap-green-dark" />
                {order.customerName}
              </p>
              <a
                href={`mailto:${order.customerEmail}`}
                className="flex items-center gap-1.5 break-all font-semibold text-slate-700 hover:text-snap-green-dark hover:underline"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                {order.customerEmail}
              </a>
              <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                {order.customerPhone ? (
                  <a
                    href={`tel:${order.customerPhone}`}
                    className="hover:text-snap-green-dark hover:underline"
                  >
                    {order.customerPhone}
                  </a>
                ) : (
                  <span className="text-slate-400">{t('Sin teléfono', 'No phone')}</span>
                )}
              </p>
            </div>

            {/* Estado y Logística */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {t('Estado y Entrega', 'Status & Delivery')}
              </p>
              <p className="font-extrabold text-slate-950">
                {order.deliveryConfirmation?.confirmed
                  ? t('Entregado / Finalizado', 'Delivered / Completed')
                  : `${t('Etapa', 'Stage')} ${stageProgress.stepNumber}/${stageProgress.total}: ${
                      locale === 'en'
                        ? stageProgress.stageDef.labelEn
                        : stageProgress.stageDef.label
                    }`}
              </p>
              <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                {t('Técnico:', 'Technician:')}{' '}
                <strong className="text-slate-950">
                  {techName || t('Sin asignar', 'Unassigned')}
                </strong>
              </p>
              <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                {order.fulfillmentMethod === 'UPS_SHIPPING' ? (
                  <Truck className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                ) : order.fulfillmentMethod === 'LOCAL_PICKUP' ? (
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                ) : (
                  <Wrench className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                )}
                {order.fulfillmentMethod === 'UPS_SHIPPING'
                  ? t('Envío Nacional UPS', 'UPS Shipping')
                  : order.fulfillmentMethod === 'LOCAL_PICKUP'
                    ? t('Retiro y Entrega Local', 'Local Pickup & Delivery')
                    : t('Visita en el Taller', 'Workshop Visit')}
              </p>
              {order.fulfillmentMethod === 'UPS_SHIPPING' && (
                <p className="font-mono text-[11px] text-slate-600">
                  {order.upsDispatch?.trackingNumber
                    ? `${t('Enviado · Guía:', 'Shipped · Tracking:')} ${order.upsDispatch.trackingNumber}`
                    : order.shippingLabel?.upsTrackingNumber
                      ? `${t('Pendiente envío · Guía:', 'Pending drop-off · Label:')} ${order.shippingLabel.upsTrackingNumber}`
                      : t('Sin etiqueta generada', 'No label generated')}
                </p>
              )}
              {order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup && (
                <p className="text-[11px] text-slate-600">
                  {order.localPickup.devicePickedUp
                    ? t('Paquete ya recogido (regresando/en taller)', 'Package picked up (returning/at lab)')
                    : order.localPickup.status === 'MUTUALLY_ACCEPTED'
                      ? t('Tarifa aceptada · Pendiente de recogida', 'Fee agreed · Pending pickup')
                      : order.localPickup.status === 'AWAITING_CLIENT_ACCEPTANCE'
                        ? t('Tarifa cotizada · Esperando al cliente', 'Fee quoted · Awaiting client')
                        : t('Esperando tarifa local del técnico', 'Awaiting technician local fee')}
                </p>
              )}
            </div>

            {/* Cotización, Pago y Garantía */}
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {t('Cotización, Pago y Garantía', 'Quote, Payment & Warranty')}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{t('Reparación:', 'Repair:')}</span>
                <span className="font-mono font-extrabold text-slate-950">
                  {order.quote.finalPriceUsd
                    ? `$${formatUsd(order.quote.finalPriceUsd)} USD`
                    : order.quote.maxPriceUsd > 0
                      ? `$${order.quote.minPriceUsd}–$${order.quote.maxPriceUsd}`
                      : t('Pendiente', 'Pending')}
                </span>
              </div>
              {breakdown.travelFeeUsd > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{t('Viaje local:', 'Local fee:')}</span>
                  <span className="font-mono font-bold text-slate-900">
                    ${formatUsd(breakdown.travelFeeUsd)} USD
                  </span>
                </div>
              )}
              {breakdown.totalUsd > 0 && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-1">
                  <span className="flex items-center gap-1 font-bold text-slate-700">
                    <DollarSign className="h-3 w-3 text-snap-green-dark" />
                    {t('Total c/taxes:', 'Total w/tax:')}
                  </span>
                  <span className="font-mono font-black text-snap-green-dark">
                    ${formatUsd(breakdown.totalUsd)} USD
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{t('Pago:', 'Payment:')}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    receipt.status === 'PAID'
                      ? 'bg-snap-green text-slate-950'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {receipt.status === 'PAID'
                    ? t('PAGADO', 'PAID')
                    : t('PENDIENTE', 'PENDING')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-slate-500">
                  <ShieldCheck className="h-3 w-3 text-snap-green-dark" />
                  {t('Garantía:', 'Warranty:')}
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-800">
                  {warranty.durationDays}d · {warranty.warrantyCode}
                </span>
              </div>
            </div>
          </div>

          {/* Direcciones si existen */}
          {(order.shippingAddress || order.localPickup) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {order.shippingAddress && (
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {t('Dirección UPS del Cliente', 'Client UPS Address')}
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {order.shippingAddress.streetAddress}, {order.shippingAddress.city},{' '}
                    {order.shippingAddress.state} {order.shippingAddress.zipCode}
                  </p>
                </div>
              )}
              {order.localPickup && (
                <>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                      {t('Recogida Local', 'Local Pickup Address')}
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {order.localPickup.pickupAddress.streetAddress},{' '}
                      {order.localPickup.pickupAddress.city},{' '}
                      {order.localPickup.pickupAddress.state}{' '}
                      {order.localPickup.pickupAddress.zipCode}
                    </p>
                    {order.localPickup.pickupAddress.referenceNotes && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {order.localPickup.pickupAddress.referenceNotes}
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                      {t('Entrega Local', 'Local Delivery Address')}
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {order.localPickup.deliveryAddress.streetAddress},{' '}
                      {order.localPickup.deliveryAddress.city},{' '}
                      {order.localPickup.deliveryAddress.state}{' '}
                      {order.localPickup.deliveryAddress.zipCode}
                    </p>
                    {order.localPickup.deliveryAddress.referenceNotes && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {order.localPickup.deliveryAddress.referenceNotes}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Equipo, Diagnóstico y Plan de Reparación */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-extrabold text-slate-950">
                <Package className="h-4 w-4 text-snap-green-dark" />
                {getCategoryLabel(order.device.category, locale)} · {order.device.brand}{' '}
                {order.device.model}
                {order.device.serialNumber ? ` · S/N: ${order.device.serialNumber}` : ''}
              </p>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                {t('Tiempo estimado:', 'Turnaround:')}{' '}
                {localizeEstimatedDays(order.quote.estimatedDays, locale)}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {t('Síntoma reportado por el cliente', 'Client reported issue')}
                </p>
                <p className="mt-0.5 text-slate-700">{order.device.issueDescription}</p>
              </div>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {t('Falla identificada / Diagnóstico', 'Identified fault / Diagnosis')}
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {localizedDiag.suspectedFault}
                </p>
                {localizedDiag.technicalSummary && (
                  <p className="mt-1 text-slate-600">{localizedDiag.technicalSummary}</p>
                )}
              </div>
            </div>

            {order.diagnostic.technicianNotes && (
              <div className="rounded-xl border border-snap-green-border bg-snap-green-soft/50 px-3 py-2">
                <p className="font-bold text-snap-green-deep">
                  {t('Bitácora / Notas del técnico:', 'Technician notes:')}
                </p>
                <p className="mt-0.5 text-slate-800">{order.diagnostic.technicianNotes}</p>
              </div>
            )}

            {order.finalRepairSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="font-bold text-slate-900">
                  {t('Resumen técnico final:', 'Final technical summary:')}
                </p>
                <p className="mt-0.5 whitespace-pre-line text-slate-700">
                  {order.finalRepairSummary}
                </p>
              </div>
            )}

            {repairSteps.length > 0 && (
              <div className="border-t border-slate-100 pt-2.5">
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <ClipboardList className="h-3.5 w-3.5 text-snap-green-dark" />
                  {t('Plan de reparación aprobado', 'Approved repair plan')} ({repairSteps.length})
                </p>
                <ol className="space-y-1">
                  {repairSteps.map((st, idx) => (
                    <li key={idx} className="text-slate-700">
                      <strong className="text-slate-900">
                        {idx + 1}. {st.title}:
                      </strong>{' '}
                      {st.detail}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {localizedDiag.requiredParts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <Cpu className="h-3 w-3 text-snap-green-dark" />
                  {t('Piezas:', 'Parts:')}
                </span>
                {localizedDiag.requiredParts.map((part, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {part}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Fotos del cliente y fotos antes/después del taller */}
          {order.device.photoDataUrls?.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {t('Fotos enviadas por el cliente', 'Photos submitted by client')} (
                {order.device.photoDataUrls.length})
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {order.device.photoDataUrls.map((src, idx) => (
                  <a
                    key={idx}
                    href={src}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-xl border border-slate-200"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`${t('Foto cliente', 'Client photo')} ${idx + 1}`}
                      className="h-24 w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            </div>
          )}

          {(order.repairPhotos?.beforePhoto || order.repairPhotos?.afterPhoto) && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <RepairBeforeAfterGallery
                photos={order.repairPhotos}
                showPlaceholders={false}
                compact
              />
            </div>
          )}

          <p className="text-[11px] text-slate-400">
            {t('Taller:', 'Workshop:')} {workshopAddress.facilityName} ·{' '}
            {workshopAddress.streetAddress}, {formatWorkshopCityStateZip(workshopAddress)}
          </p>
        </div>
      )}
    </div>
  );
}

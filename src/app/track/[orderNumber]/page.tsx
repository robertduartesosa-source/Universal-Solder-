'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Cpu,
  Package,
  PackageCheck,
  MapPin,
  RefreshCw,
  AlertCircle,
  Printer,
  Wrench,
  ShieldCheck,
  Receipt,
  BellRing,
  CheckCircle2,
  User as UserIcon,
  Mail,
  Phone,
  UserCheck,
  Copy,
  Check,
  Hourglass,
  Truck,
  Lock,
} from 'lucide-react';
import { apiFetch, isApiError } from '@/lib/api-client';
import { subscribeToOrdersSync } from '@/lib/live-sync';
import {
  computeMaintenanceState,
  formatMaintenanceDate,
  formatMaintenanceInterval,
  isOrderFinalized,
} from '@/lib/maintenance';
import { isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import { localizeDiagnosticForDisplay } from '@/lib/repair-plan';
import { getCategoryLabel, getDisplayTechnicianName, getStageProgress } from '@/lib/stages';
import {
  DEFAULT_WORKSHOP_ADDRESS,
  formatWorkshopCityStateZip,
  formatWorkshopShortLocation,
} from '@/lib/ups';
import {
  calculateOrderPaymentBreakdown,
  canClientChangeFulfillment,
  formatUsd,
  isOrderWarrantyAndReceiptUnlocked,
} from '@/lib/warranty';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import FulfillmentSceneAnimation from '@/components/FulfillmentSceneAnimation';
import LocalPickupVoucher from '@/components/LocalPickupVoucher';
import {
  MobileCollapsibleCard,
  MobileSegmentedTabs,
} from '@/components/MobileAppPrimitives';
import OrderReceiptAndWarranty from '@/components/OrderReceiptAndWarranty';
import RepairBeforeAfterGallery from '@/components/RepairBeforeAfterGallery';
import RepairPlanShowcase from '@/components/RepairPlanShowcase';
import TrackingPipeline from '@/components/TrackingPipeline';
import UpsShippingLabel from '@/components/UpsShippingLabel';
import WarrantyScanBanner from '@/components/WarrantyScanBanner';
import WorkshopEvaluationAnimation from '@/components/WorkshopEvaluationAnimation';
import WorkshopRepairQueueAnimation from '@/components/WorkshopRepairQueueAnimation';
import type { RepairOrder, WorkshopAddress } from '@/types/snapfix';

export default function OrderTrackingDetailPage() {
  const params = useParams<{ orderNumber: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { locale, t } = useLanguage();
  const rawOrderKey = params?.orderNumber ? decodeURIComponent(params.orderNumber) : '';

  const [order, setOrder] = useState<RepairOrder | null>(null);
  const [lookupType, setLookupType] = useState<'ORDER' | 'WARRANTY'>('ORDER');
  const [workshopAddress, setWorkshopAddress] = useState<WorkshopAddress>(
    DEFAULT_WORKSHOP_ADDRESS
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUpsLabel, setShowUpsLabel] = useState(false);
  const [showReceiptAndWarranty, setShowReceiptAndWarranty] = useState(false);
  const [showPickupVoucher, setShowPickupVoucher] = useState(false);
  const [mobileTab, setMobileTab] = useState<'status' | 'details'>('status');
  const [togglingRecurring, setTogglingRecurring] = useState(false);
  const [recurringMsg, setRecurringMsg] = useState<string | null>(null);
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);
  const [upsTrackingInput, setUpsTrackingInput] = useState('');
  const [submittingUpsTracking, setSubmittingUpsTracking] = useState(false);
  const [upsTrackingFeedback, setUpsTrackingFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const lastUpdatedAtRef = useRef<string | null>(null);

  useEffect(() => {
    lastUpdatedAtRef.current = order?.updatedAt ?? null;
  }, [order?.updatedAt]);

  async function handleCopyOrderNumber(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedOrderNum(true);
      window.setTimeout(() => setCopiedOrderNum(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleSubmitUpsTracking(e: React.FormEvent, overrideTracking?: string) {
    e.preventDefault();
    if (!order || submittingUpsTracking) return;
    const rawValue = (overrideTracking ?? upsTrackingInput).trim();
    if (rawValue.length < 6) {
      setUpsTrackingFeedback({
        type: 'error',
        text: t(
          'Ingresa un número de rastreo UPS válido (mínimo 6 caracteres).',
          'Enter a valid UPS tracking number (at least 6 characters).'
        ),
      });
      return;
    }
    setSubmittingUpsTracking(true);
    setUpsTrackingFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/ups-tracking`,
        {
          method: 'POST',
          body: JSON.stringify({ trackingNumber: rawValue }),
        }
      );
      setOrder(res.order);
      setUpsTrackingInput('');
      setUpsTrackingFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setUpsTrackingFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo registrar el número de rastreo UPS.',
                'Could not submit the UPS tracking number.'
              ),
      });
    } finally {
      setSubmittingUpsTracking(false);
    }
  }

  async function handleToggleRecurring(nextVal: boolean) {
    if (!order) return;
    setTogglingRecurring(true);
    setRecurringMsg(null);
    try {
      const res = await apiFetch<{
        order: RepairOrder;
        spawnedOrder?: RepairOrder | null;
        message: string;
      }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/recurring-maintenance`,
        {
          method: 'PATCH',
          body: JSON.stringify({ recurringEnabled: nextVal }),
        }
      );
      setOrder(res.order);
      setRecurringMsg(res.message);
    } catch (err) {
      setRecurringMsg(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo actualizar el mantenimiento recurrente.',
              'Could not update recurring maintenance.'
            )
      );
    } finally {
      setTogglingRecurring(false);
    }
  }

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!rawOrderKey) return;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        if (silent) {
          const sinceParam = lastUpdatedAtRef.current
            ? `?since=${encodeURIComponent(lastUpdatedAtRef.current)}`
            : '';
          const res = await apiFetch<{
            unchanged?: boolean;
            order?: RepairOrder;
            lookupType?: 'ORDER' | 'WARRANTY';
          }>(`/api/orders/${encodeURIComponent(rawOrderKey)}${sinceParam}`);
          if (res.unchanged || !res.order) return;
          const nextOrder = res.order;
          setOrder((prev) =>
            prev &&
            prev.updatedAt === nextOrder.updatedAt &&
            prev.currentStage === nextOrder.currentStage &&
            prev.fulfillmentMethod === nextOrder.fulfillmentMethod &&
            prev.localPickup?.status === nextOrder.localPickup?.status &&
            Boolean(prev.localPickup?.devicePickedUp) ===
              Boolean(nextOrder.localPickup?.devicePickedUp) &&
            (prev.upsDispatch?.trackingNumber ?? '') ===
              (nextOrder.upsDispatch?.trackingNumber ?? '')
              ? prev
              : nextOrder
          );
          return;
        }

        const [res, addrRes] = await Promise.all([
          apiFetch<{ order: RepairOrder; lookupType?: 'ORDER' | 'WARRANTY' }>(
            `/api/orders/${encodeURIComponent(rawOrderKey)}`
          ),
          apiFetch<{ address: WorkshopAddress }>('/api/workshop-address').catch(() => ({
            address: DEFAULT_WORKSHOP_ADDRESS,
          })),
        ]);
        const resolvedLookup: 'ORDER' | 'WARRANTY' =
          res.lookupType === 'WARRANTY' || isWarrantyKey(normalizeOrderKey(rawOrderKey))
            ? 'WARRANTY'
            : 'ORDER';
        setOrder(res.order);
        setLookupType(resolvedLookup);
        if (resolvedLookup === 'WARRANTY') {
          setShowReceiptAndWarranty(true);
        }
        if (addrRes.address) {
          setWorkshopAddress(addrRes.address);
        }
      } catch (err) {
        if (isApiError(err) && err.status === 404) {
          const isDeletedGuest = Boolean(err.data?.deletedGuestQuote);
          // Si la orden/cotización fue eliminada mientras la veía (o era del cliente), desaparecerá y llevará al inicio
          if (silent || isDeletedGuest || user?.role === 'CLIENT') {
            setOrder(null);
            setError(null);
            router.replace('/');
            return;
          }
        }
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : t('No se encontró la orden.', 'Order not found.')
          );
          setOrder(null);
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [rawOrderKey, router, t, user?.role]
  );

  useEffect(() => {
    void loadOrder(false);
  }, [loadOrder]);

  useEffect(() => {
    if (!rawOrderKey) return;
    return subscribeToOrdersSync({
      onSync: () => void loadOrder(true),
      intervalMs: 3000,
      orderNumberFilter: order?.orderNumber || rawOrderKey,
    });
  }, [loadOrder, order?.orderNumber, rawOrderKey]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-kickoff">
        <RefreshCw className="mx-auto h-7 w-7 animate-spin text-snap-green-dark" />
        <p className="mt-3 text-sm font-semibold text-slate-600">
          {t('Consultando orden', 'Looking up order')} {rawOrderKey}...
        </p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff">
        <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
        <h1 className="mt-3 text-xl font-extrabold text-slate-950">
          {t('Orden no encontrada', 'Order not found')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {error || t(`No existe un registro para "${rawOrderKey}".`, `No record for "${rawOrderKey}".`)}
        </p>
        <Link
          href="/track"
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('Intentar otra búsqueda', 'Try another search')}
        </Link>
      </div>
    );
  }

  const canChangeFulfillment = canClientChangeFulfillment(order);
  const upsTrackingSubmitted = Boolean(order.upsDispatch?.trackingNumber?.trim());
  const stageProgress = getStageProgress(order.currentStage, order.fulfillmentMethod);
  const mobileProgressPct = order.deliveryConfirmation?.confirmed
    ? 100
    : Math.round((stageProgress.stepNumber / Math.max(1, stageProgress.total)) * 100);

  const changeDeliveryHref = `/diagnose?order=${encodeURIComponent(order.orderNumber)}&editDelivery=1`;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Encabezado compacto + acciones horizontales + pestañas EXCLUSIVOS para teléfono (< 768px) */}
      <div className="no-print space-y-3 md:hidden">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-kickoff">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyOrderNumber(order.orderNumber)}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2.5 py-0.5 font-mono text-[11px] font-bold text-snap-green"
                >
                  {order.orderNumber}
                  {copiedOrderNum ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                </button>
                <span className="rounded-full bg-snap-green-soft px-2 py-0.5 text-[10px] font-extrabold text-snap-green-dark">
                  {order.deliveryConfirmation?.confirmed
                    ? t('Finalizado', 'Completed')
                    : `${t('Etapa', 'Stage')} ${stageProgress.stepNumber}/${stageProgress.total}`}
                </span>
              </div>
              <h1 className="mt-1.5 truncate text-base font-black text-slate-950">
                {order.device.brand} {order.device.model}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void loadOrder()}
              aria-label={t('Actualizar', 'Refresh')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:scale-90"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-snap-green transition-all"
              style={{ width: `${mobileProgressPct}%` }}
            />
          </div>

          {/* Acciones rápidas en carrusel horizontal */}
          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
            {canChangeFulfillment && (
              <Link
                href={changeDeliveryHref}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-900"
              >
                <ArrowLeft className="h-3 w-3 text-snap-green-dark" />
                {t('Cambiar Entrega', 'Change Delivery')}
              </Link>
            )}
            {(isOrderWarrantyAndReceiptUnlocked(order) || lookupType === 'WARRANTY') && (
              <button
                type="button"
                onClick={() => setShowReceiptAndWarranty((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-900"
              >
                <Receipt className="h-3 w-3 text-snap-green-dark" />
                {showReceiptAndWarranty
                  ? t('Ocultar Recibo', 'Hide Receipt')
                  : t('Recibo y Garantía', 'Receipt & Warranty')}
              </button>
            )}
            {order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup && (
              <button
                type="button"
                onClick={() => setShowPickupVoucher((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-snap-green bg-snap-green-soft px-3 py-1.5 text-[11px] font-bold text-snap-green-dark"
              >
                <Printer className="h-3 w-3" />
                {showPickupVoucher ? t('Ocultar Comprob.', 'Hide Voucher') : t('Comprobante', 'Voucher')}
              </button>
            )}
            {order.shippingLabel && (
              <button
                type="button"
                onClick={() => setShowUpsLabel((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-snap-green bg-snap-green-soft px-3 py-1.5 text-[11px] font-bold text-snap-green-dark"
              >
                <Printer className="h-3 w-3" />
                {showUpsLabel ? t('Ocultar UPS', 'Hide UPS') : t('Etiqueta UPS', 'UPS Label')}
              </button>
            )}
          </div>
        </div>

        <MobileSegmentedTabs
          activeKey={mobileTab}
          onChange={setMobileTab}
          tabs={[
            { key: 'status', label: t('Progreso en Vivo', 'Live Progress') },
            { key: 'details', label: t('Equipo y Datos', 'Device & Info') },
          ]}
        />
      </div>

      {/* Barra superior de escritorio (>= 768px — 100% intacta en PC) */}
      <div className="no-print hidden flex-wrap items-center justify-between gap-3 md:flex">
        <Link
          href="/track"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('Volver al buscador', 'Back to search')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {canChangeFulfillment && (
            <Link
              href={changeDeliveryHref}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-900 transition hover:border-snap-green hover:bg-snap-green-soft"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-snap-green-dark" />
              {t('Cambiar Método de Entrega', 'Change Delivery Method')}
            </Link>
          )}
          {(isOrderWarrantyAndReceiptUnlocked(order) || lookupType === 'WARRANTY') && (
            <button
              type="button"
              onClick={() => setShowReceiptAndWarranty((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-900 transition hover:border-snap-green hover:bg-snap-green-soft"
            >
              <Receipt className="h-3.5 w-3.5 text-snap-green-dark" />
              {showReceiptAndWarranty
                ? t('Ocultar Recibo y Garantía', 'Hide Receipt & Warranty')
                : t('Recibo de Pago y Garantía', 'Payment Receipt & Warranty')}
            </button>
          )}
          {order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup && (
            <button
              type="button"
              onClick={() => setShowPickupVoucher((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-snap-green bg-snap-green-soft px-4 py-1.5 text-xs font-bold text-snap-green-dark transition hover:bg-snap-green hover:text-slate-950"
            >
              <Printer className="h-3.5 w-3.5" />
              {showPickupVoucher
                ? t('Ocultar Comprobante de Recolección', 'Hide Pickup Voucher')
                : t('Comprobante de Recolección', 'Pickup Voucher')}
            </button>
          )}
          {order.shippingLabel && (
            <button
              type="button"
              onClick={() => setShowUpsLabel((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-snap-green bg-snap-green-soft px-4 py-1.5 text-xs font-bold text-snap-green-dark transition hover:bg-snap-green hover:text-slate-950"
            >
              <Printer className="h-3.5 w-3.5" />
              {showUpsLabel
                ? t('Ocultar Etiqueta UPS', 'Hide UPS Label')
                : t('Ver / Imprimir Etiqueta UPS', 'View / Print UPS Label')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadOrder()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('Actualizar', 'Refresh')}
          </button>
        </div>
      </div>

      {showPickupVoucher &&
        order.fulfillmentMethod === 'LOCAL_PICKUP' &&
        order.localPickup && (
          <LocalPickupVoucher order={order} workshopAddress={workshopAddress} />
        )}

      {showReceiptAndWarranty &&
        (isOrderWarrantyAndReceiptUnlocked(order) || lookupType === 'WARRANTY') && (
          <OrderReceiptAndWarranty
            order={order}
            workshopAddress={workshopAddress}
          />
        )}

      {showUpsLabel && order.shippingLabel && (
        <UpsShippingLabel
          label={order.shippingLabel}
          deviceSummary={`${order.device.brand} ${order.device.model}`}
        />
      )}

      <div className="no-print grid gap-4 md:gap-6 lg:grid-cols-12">
        <div
          className={`${
            mobileTab === 'status' ? 'block' : 'hidden'
          } space-y-4 md:block md:space-y-6 lg:col-span-8`}
        >
          {/* Anuncio Final "Entregado / Finalizado" (solo cuando el taller confirma la entrega final) */}
          {order.deliveryConfirmation?.confirmed && (
            <div className="rounded-3xl border-2 border-snap-green bg-slate-50 p-5 shadow-kickoff">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm">
                    <CheckCircle2 className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-xl font-black text-slate-950">
                      {t('Entregado / Finalizado', 'Delivered / Completed')}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      {t(
                        `Entrega confirmada por ${order.deliveryConfirmation.confirmedByName || order.customerName}${order.deliveryConfirmation.confirmedAt ? ` el ${formatMaintenanceDate(order.deliveryConfirmation.confirmedAt, locale)}` : ''}. ¡Gracias por confiar en UniversSolder!`,
                        `Delivery confirmed by ${order.deliveryConfirmation.confirmedByName || order.customerName}${order.deliveryConfirmation.confirmedAt ? ` on ${formatMaintenanceDate(order.deliveryConfirmation.confirmedAt, locale)}` : ''}. Thank you for choosing UniversSolder!`
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReceiptAndWarranty((v) => !v)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-slate-900 transition hover:border-snap-green"
                  >
                    <Receipt className="h-3.5 w-3.5 text-snap-green-dark" />
                    {showReceiptAndWarranty
                      ? t('Ocultar Recibo', 'Hide Receipt')
                      : t('Ver / Imprimir Recibo', 'View / Print Receipt')}
                  </button>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-4 py-1.5 text-xs font-black uppercase tracking-wide text-slate-950">
                    <PackageCheck className="h-4 w-4" />
                    {t('Finalizado', 'Completed')}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Resumen Técnico de la Reparación (solo visible si el técnico lo agregó al finalizar) */}
          {order.deliveryConfirmation?.confirmed && order.finalRepairSummary?.trim() && (
            <div className="rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <Wrench className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black uppercase tracking-wider text-snap-green-dark">
                    {t('Resumen Técnico de la Reparación', 'Technical Repair Summary')}
                  </h3>
                  <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {order.finalRepairSummary}
                  </p>
                  {(order.finalRepairSummaryUpdatedByName ||
                    order.finalRepairSummaryUpdatedAt) && (
                    <p className="mt-2 text-[11px] font-semibold text-slate-500">
                      {order.finalRepairSummaryUpdatedByName || ''}
                      {order.finalRepairSummaryUpdatedAt
                        ? ` · ${formatMaintenanceDate(order.finalRepairSummaryUpdatedAt, locale)}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {order.orderKind === 'RECURRING_MAINTENANCE' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 font-extrabold text-amber-900">
                <RefreshCw className="h-4 w-4 shrink-0" />
                {t(
                  'Orden de Mantenimiento General Recurrente',
                  'Recurring General Maintenance Order'
                )}
              </div>
              {order.parentOrderNumber && (
                <Link
                  href={`/track/${encodeURIComponent(order.parentOrderNumber)}`}
                  className="font-mono text-[11px] font-bold text-slate-700 hover:underline"
                >
                  {t('Orden origen:', 'Origin order:')} {order.parentOrderNumber}
                </Link>
              )}
            </div>
          )}

          {/* Alerta de Mantenimiento General y palanca de Mantenimiento Recurrente:
              SOLO aparece cuando la orden está finalizada y el técnico estipuló que lleva mantenimiento */}
          {(() => {
            const finalized = isOrderFinalized(order);
            const maintenance = computeMaintenanceState(order);
            const alert = order.maintenanceAlert;
            if (!finalized || !alert || !alert.enabled) {
              return null;
            }
            const canToggleRecurring =
              Boolean(user) &&
              (user?.id === order.userId ||
                user?.email.trim().toLowerCase() ===
                  order.customerEmail.trim().toLowerCase() ||
                user?.role !== 'CLIENT') &&
              !alert.spawnedOrderNumber &&
              !alert.completedAt;
            return (
              <div
                className={`space-y-3 rounded-2xl p-4 ${
                  maintenance.recurringEnabled
                    ? 'border border-snap-green-border bg-snap-green-soft/50'
                    : 'border border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        maintenance.recurringEnabled
                          ? 'bg-snap-green text-slate-950'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      <BellRing className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-slate-950">
                        {maintenance.recurringEnabled
                          ? t(
                              'Recordatorio de mantenimiento recurrente activado',
                              'Recurring maintenance reminder active'
                            )
                          : t(
                              'Recordatorio de mantenimiento recurrente desactivado',
                              'Recurring maintenance reminder disabled'
                            )}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
                        {formatMaintenanceInterval(
                          maintenance.originalIntervalDays,
                          locale
                        )}
                        {alert.scheduledFor &&
                          ` · ${t('Próximo recordatorio:', 'Next reminder:')} ${formatMaintenanceDate(
                            alert.scheduledFor,
                            locale
                          )}`}
                      </p>
                      {alert.notes && (
                        <p className="mt-0.5 text-xs text-slate-600">{alert.notes}</p>
                      )}
                    </div>
                  </div>

                  {alert.spawnedOrderNumber ? (
                    <Link
                      href={`/track/${encodeURIComponent(alert.spawnedOrderNumber)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-extrabold text-snap-green"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {t('Ver orden recurrente:', 'View recurring order:')}{' '}
                      {alert.spawnedOrderNumber}
                    </Link>
                  ) : (
                    canToggleRecurring && (
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="text-xs font-extrabold text-slate-800">
                          {togglingRecurring
                            ? t('Guardando...', 'Saving...')
                            : maintenance.recurringEnabled
                              ? t('Desactivar', 'Disable')
                              : t('Activar', 'Enable')}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={maintenance.recurringEnabled}
                          aria-label={t(
                            'Activar o desactivar recordatorio de mantenimiento recurrente',
                            'Toggle recurring maintenance reminder'
                          )}
                          disabled={togglingRecurring}
                          onClick={() =>
                            void handleToggleRecurring(!maintenance.recurringEnabled)
                          }
                          className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full border transition focus:outline-none focus:ring-2 focus:ring-snap-green/40 disabled:opacity-60 ${
                            maintenance.recurringEnabled
                              ? 'border-snap-green bg-snap-green'
                              : 'border-slate-300 bg-slate-200'
                          }`}
                          style={{ width: '3.25rem' }}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition ${
                              maintenance.recurringEnabled
                                ? 'translate-x-6 bg-slate-950'
                                : 'translate-x-1 bg-slate-400'
                            }`}
                          />
                        </button>
                      </div>
                    )
                  )}
                </div>

                {recurringMsg && (
                  <p className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-800">
                    {recurringMsg}
                  </p>
                )}
              </div>
            );
          })()}

          <WarrantyScanBanner
            order={order}
            highlighted={lookupType === 'WARRANTY'}
          />
          {order.evaluationStatus === 'PENDING_EVALUATION' && (
            <div className="space-y-4 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
              <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                {t(
                  'Tu dispositivo está siendo evaluado por nuestros técnicos',
                  'Your device is being evaluated by our technicians'
                )}
              </h2>
              <WorkshopEvaluationAnimation
                technicianName={getDisplayTechnicianName(order)}
                orderNumber={order.orderNumber}
              />
            </div>
          )}
          {order.evaluationStatus === 'EVALUATION_APPROVED' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-snap-green bg-snap-green-soft/60 p-5">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-snap-green-deep">
                  {t('Evaluación Aprobada por tu Técnico', 'Technician Evaluation Approved')}
                </p>
                <p className="mt-1 text-lg font-black text-slate-950">
                  {t('Precio Final del Arreglo:', 'Final Repair Price:')}{' '}
                  <span className="text-snap-green-dark">
                    ${order.quote.finalPriceUsd ?? order.quote.minPriceUsd} USD
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t(
                    'Revisa los pasos detallados abajo y decide si continuar a la entrega o rechazar la oferta.',
                    'Review the detailed steps below and decide whether to continue to delivery or decline the offer.'
                  )}
                </p>
              </div>
              <Link
                href={`/diagnose?order=${encodeURIComponent(order.orderNumber)}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white"
              >
                {t('Continuar o Rechazar Oferta', 'Continue or Decline Offer')}
              </Link>
            </div>
          )}
          {/* Etapa 1 · Orden creada / Preparación de entrega (visible también si el técnico regresa a Etapa 1) */}
          {order.currentStage === 'ORDER_CREATED' &&
            order.evaluationStatus !== 'PENDING_EVALUATION' &&
            order.evaluationStatus !== 'EVALUATION_APPROVED' &&
            order.evaluationStatus !== 'CLIENT_REJECTED' && (
              <div className="space-y-3 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {t(
                        'Etapa 1 · Orden creada y preparación de entrega',
                        'Stage 1 · Order Created & Delivery Setup'
                      )}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                      {t(
                        'Tu orden está en la etapa inicial. Puedes revisar o cambiar tu método de entrega (Envío UPS, Retiro Local o Visita en el Taller) antes de continuar.',
                        'Your order is in the initial stage. You can review or change your delivery method (UPS Shipping, Local Pickup, or Workshop Visit) before continuing.'
                      )}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                    {t('Etapa 1 · Orden creada', 'Stage 1 · Order created')}
                  </span>
                </div>
                {canChangeFulfillment && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/50 px-4 py-3 text-xs">
                    <p className="font-semibold text-slate-700">
                      {t(
                        '¿Deseas regresar y cambiar cómo entregarás tu dispositivo?',
                        'Want to go back and change how you will deliver your device?'
                      )}
                    </p>
                    <Link
                      href={changeDeliveryHref}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                    </Link>
                  </div>
                )}
              </div>
            )}

          {/* Etapa 2 · Retiro Local en 2 sub-etapas sincronizadas: 1) Ida a recoger · 2) De regreso al taller */}
          {order.fulfillmentMethod === 'LOCAL_PICKUP' &&
            order.currentStage === 'IN_TRANSIT_RECEIVED' && (() => {
              const pickupAgreed = order.localPickup?.status === 'MUTUALLY_ACCEPTED';
              const devicePickedUp = Boolean(order.localPickup?.devicePickedUp);
              const pickupPhase: 'coordinating' | 'outbound' | 'return' = devicePickedUp
                ? 'return'
                : pickupAgreed
                  ? 'outbound'
                  : 'coordinating';
              return (
                <div className="space-y-3 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                        {pickupPhase === 'return'
                          ? t(
                              'Dispositivo recogido · De regreso al taller',
                              'Device Picked Up · Returning to Workshop'
                            )
                          : pickupPhase === 'outbound'
                            ? t(
                                'Recogida Local Confirmada · Ida a recoger',
                                'Local Pickup Confirmed · Heading to Pick Up'
                              )
                            : t('En proceso de recogida', 'Pickup in Progress')}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                        {pickupPhase === 'return'
                          ? t(
                              'Tu equipo ya fue recogido y viaja en nuestro vehículo UniversSolder de regreso hacia el taller para entrar a la cola de reparación.',
                              'Your device has been picked up and is traveling in our UniversSolder vehicle back to the workshop to enter the repair queue.'
                            )
                          : pickupPhase === 'outbound'
                            ? t(
                                'Recogida confirmada. Nuestro vehículo UniversSolder va en camino desde el taller hacia tu domicilio para recoger tu dispositivo.',
                                'Pickup confirmed. Our UniversSolder vehicle is driving from the workshop to your address to pick up your device.'
                              )
                            : t(
                                'Coordinando direcciones y tarifa de recogida local con tu técnico antes de salir hacia tu domicilio.',
                                'Coordinating pickup addresses and fee with your technician before heading to your address.'
                              )}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                      {pickupPhase === 'return'
                        ? t('Regreso · Casa → Taller', 'Return · Home → Lab')
                        : pickupPhase === 'outbound'
                          ? t('Ida · Taller → Casa', 'Outbound · Lab → Home')
                          : t('Coordinando recogida', 'Coordinating pickup')}
                    </span>
                  </div>
                  <FulfillmentSceneAnimation
                    method="LOCAL_PICKUP"
                    workshopAddress={workshopAddress}
                    localPickupPhase={pickupPhase}
                    localPickupConfirmed={devicePickedUp}
                  />
                  {order.localPickup && (
                    <LocalPickupVoucher
                      order={order}
                      workshopAddress={workshopAddress}
                      collapsible
                    />
                  )}
                  {canChangeFulfillment ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/50 px-4 py-3 text-xs">
                      <p className="font-semibold text-slate-700">
                        {t(
                          'Mientras el paquete no haya sido recogido, puedes cambiar direcciones o elegir Envío UPS / Visita en el Taller.',
                          'As long as your package has not been picked up yet, you can update addresses or switch to UPS Shipping / Workshop Visit.'
                        )}
                      </p>
                      <Link
                        href={changeDeliveryHref}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                      </Link>
                    </div>
                  ) : (
                    devicePickedUp && (
                      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600">
                        <Lock className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                        <span>
                          {t(
                            'Paquete recogido por el técnico rumbo al taller · El método de entrega ya no puede modificarse.',
                            'Package picked up by technician heading to the workshop · Delivery method can no longer be changed.'
                          )}
                        </span>
                      </div>
                    )
                  )}
                </div>
              );
            })()}

          {/* Etapa 2 · Envío UPS (antes de dar rastreo = editable; después de dar rastreo = enviado y bloqueado) */}
          {order.fulfillmentMethod === 'UPS_SHIPPING' &&
            order.currentStage === 'IN_TRANSIT_RECEIVED' && (
              <div className="space-y-3 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {upsTrackingSubmitted
                        ? t(
                            'Paquete enviado · En tránsito UPS hacia el taller',
                            'Package Shipped · UPS Transit to Workshop'
                          )
                        : t(
                            'Envío UPS · Pendiente de número de rastreo',
                            'UPS Shipping · Pending Tracking Number'
                          )}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                      {upsTrackingSubmitted
                        ? t(
                            'Tu paquete ya fue enviado por UPS con número de rastreo confirmado rumbo al taller UniversSolder.',
                            'Your package has been shipped via UPS with a confirmed tracking number toward the UniversSolder workshop.'
                          )
                        : t(
                            'Cuando entregues tu paquete en UPS, ingresa abajo el número de rastreo. Mientras no lo envíes, puedes cambiar tu método de entrega.',
                            'Once you drop off your package at UPS, submit the tracking number below. Before shipping, you can still change your delivery method.'
                          )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {order.shippingLabel && (
                      <button
                        type="button"
                        onClick={() => setShowUpsLabel((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-snap-green bg-snap-green-soft px-3.5 py-1 text-[11px] font-extrabold text-snap-green-dark transition hover:bg-snap-green hover:text-slate-950"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {showUpsLabel
                          ? t('Ocultar Etiqueta UPS', 'Hide UPS Label')
                          : t('Imprimir Etiqueta UPS', 'Print UPS Label')}
                      </button>
                    )}
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                      {upsTrackingSubmitted
                        ? t('Paquete enviado · UPS', 'Package shipped · UPS')
                        : t('Pendiente de envío', 'Pending drop-off')}
                    </span>
                  </div>
                </div>
                <FulfillmentSceneAnimation
                  method="UPS_SHIPPING"
                  workshopAddress={workshopAddress}
                />

                {upsTrackingSubmitted && order.upsDispatch ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green bg-snap-green-soft/60 px-4 py-3 text-xs">
                    <div className="flex items-start gap-2.5">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-snap-green-dark" />
                      <div>
                        <p className="font-extrabold text-slate-950">
                          {t('Rastreo UPS confirmado:', 'Confirmed UPS Tracking:')}{' '}
                          <span className="font-mono text-snap-green-deep">
                            {order.upsDispatch.trackingNumber}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {t(
                            'Paquete marcado como enviado rumbo al taller · El método de entrega ya no puede modificarse.',
                            'Package marked as shipped to the workshop · The delivery method can no longer be changed.'
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => void handleSubmitUpsTracking(e)}
                    className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-extrabold text-slate-950">
                        <Truck className="h-4 w-4 text-snap-green-dark" />
                        {t(
                          '¿Ya enviaste tu paquete por UPS? Registra el número de rastreo',
                          'Already dropped off your package at UPS? Enter your tracking number'
                        )}
                      </p>
                      {order.shippingLabel?.upsTrackingNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            setUpsTrackingInput(order.shippingLabel!.upsTrackingNumber)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                        >
                          {t('Usar guía prepagada', 'Use prepaid tracking')}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={upsTrackingInput}
                        onChange={(e) => setUpsTrackingInput(e.target.value.toUpperCase())}
                        placeholder={
                          order.shippingLabel?.upsTrackingNumber || '1Z999AA10123456784'
                        }
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                      />
                      <button
                        type="submit"
                        disabled={submittingUpsTracking}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-extrabold text-snap-green transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-60"
                      >
                        <PackageCheck className="h-4 w-4" />
                        {submittingUpsTracking
                          ? t('Registrando...', 'Saving...')
                          : t('Confirmar Paquete Enviado', 'Confirm Package Shipped')}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {t(
                        'Al registrar el número de rastreo se notificará al taller que el paquete ya fue enviado y se bloqueará el cambio de método de entrega.',
                        'Submitting the tracking number notifies the workshop that your package is shipped and locks delivery method changes.'
                      )}
                    </p>
                    {upsTrackingFeedback && (
                      <p
                        className={`rounded-xl px-3 py-2 text-xs font-bold ${
                          upsTrackingFeedback.type === 'success'
                            ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                            : 'border border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {upsTrackingFeedback.text}
                      </p>
                    )}
                  </form>
                )}

                {canChangeFulfillment && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/50 px-4 py-3 text-xs">
                    <p className="font-semibold text-slate-700">
                      {t(
                        'Antes de enviar tu paquete, puedes cambiar a Retiro Local o traer tu equipo directamente al taller.',
                        'Before shipping your package, you can switch to Local Pickup or drop off your device directly at the workshop.'
                      )}
                    </p>
                    <Link
                      href={changeDeliveryHref}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                    </Link>
                  </div>
                )}
              </div>
            )}

          {/* Etapa 2 · Visita en el Taller / Entrega en recepción */}
          {order.fulfillmentMethod === 'OMAHA_DROPOFF' &&
            order.currentStage === 'IN_TRANSIT_RECEIVED' && (
              <div className="space-y-3 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {t(
                        'Visita en el taller · Entrega en recepción',
                        'Workshop Visit · Drop-off at Reception'
                      )}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                      {t(
                        `Diagnóstico aprobado. Presenta tu número de orden (${order.orderNumber}) en ${workshopAddress.facilityName} · ${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)} para ingresar tu equipo a la cola de reparación.`,
                        `Diagnosis approved. Provide your order number (${order.orderNumber}) at ${workshopAddress.facilityName} · ${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)} to check your device into the repair queue.`
                      )}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                    {t('Etapa 2 · Visita al taller', 'Stage 2 · Workshop visit')}
                  </span>
                </div>
                <FulfillmentSceneAnimation
                  method="OMAHA_DROPOFF"
                  workshopAddress={workshopAddress}
                />
                {canChangeFulfillment && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/50 px-4 py-3 text-xs">
                    <p className="font-semibold text-slate-700">
                      {t(
                        '¿Prefieres envío prepagado UPS o recogida a domicilio en lugar de visitar el taller?',
                        'Prefer prepaid UPS shipping or local home pickup instead of visiting the workshop?'
                      )}
                    </p>
                    <Link
                      href={changeDeliveryHref}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                    </Link>
                  </div>
                )}
              </div>
            )}

          {/* Animación de taller: En cola de reparación (muñequito verde trabajando en el taller) */}
          {order.currentStage === 'TECHNICAL_DIAGNOSIS' && (
            <div className="space-y-4 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                    <Hourglass className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {t(
                        'Su orden está en la cola de reparación',
                        'Your order is in the repair queue'
                      )}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {t(
                        'Tu equipo ya llegó al taller y fue marcado en espera de reparación. Permanecerá en la cola hasta que tu técnico comience a trabajar en tu dispositivo.',
                        'Your device has arrived at the workshop and is marked as awaiting repair. It will stay in the queue until your technician begins working on your device.'
                      )}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                  {t('En espera de reparación', 'Awaiting repair')}
                </span>
              </div>
              <WorkshopRepairQueueAnimation
                mode="queue"
                technicianName={getDisplayTechnicianName(order)}
                orderNumber={order.orderNumber}
              />
            </div>
          )}

          {/* Animación de taller: Estamos trabajando en su dispositivo */}
          {order.currentStage === 'AWAITING_APPROVAL' && (
            <div className="space-y-4 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                    <Wrench className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {t(
                        'Estamos trabajando en su dispositivo',
                        'We are working on your device'
                      )}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {t(
                        'Nuestro técnico está realizando la reparación de tu equipo en el banco técnico.',
                        'Our technician is actively repairing your device at the technical workbench.'
                      )}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                  {t('En reparación', 'In repair')}
                </span>
              </div>
              <WorkshopRepairQueueAnimation
                mode="working"
                technicianName={getDisplayTechnicianName(order)}
                orderNumber={order.orderNumber}
              />
              <RepairBeforeAfterGallery
                photos={order.repairPhotos}
                showPlaceholders
              />
            </div>
          )}

          {/* Animación Paso 5: Reparación completada / Prueba de calidad (QA) + Evidencia fotográfica */}
          {order.currentStage === 'REPAIR_COMPLETED_QA' && (
            <div className="space-y-4 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                      {t(
                        'Reparación completada / Prueba de calidad',
                        'Repair Completed / Quality Testing'
                      )}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {t(
                        'Tu dispositivo terminó su reparación y está pasando las pruebas finales de funcionamiento y control de calidad (QA) antes de salir hacia entrega.',
                        'Your device repair is complete and is undergoing final functional and quality assurance (QA) checks before delivery.'
                      )}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                  {t('Prueba de calidad (QA)', 'Quality Testing (QA)')}
                </span>
              </div>
              <WorkshopRepairQueueAnimation
                mode="qa"
                technicianName={getDisplayTechnicianName(order)}
                orderNumber={order.orderNumber}
              />
              <RepairBeforeAfterGallery photos={order.repairPhotos} />
            </div>
          )}

          {/* Último paso (Paso 6): Entrega / Pago — misma animación del paso 2 pero en camino al cliente */}
          {order.currentStage === 'READY_OR_SHIPPED' &&
            !order.deliveryConfirmation?.confirmed && (() => {
              const breakdown = calculateOrderPaymentBreakdown(order);
              return (
                <div className="space-y-4 rounded-3xl border border-snap-green-border bg-white p-5 shadow-kickoff sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                        <Receipt className="h-5 w-5" />
                      </span>
                      <div>
                        <h2 className="text-lg font-black text-slate-950 sm:text-xl">
                          {order.fulfillmentMethod === 'LOCAL_PICKUP'
                            ? t(
                                'Entrega / Pago · En camino a tu domicilio',
                                'Delivery / Payment · Heading to Your Home'
                              )
                            : order.fulfillmentMethod === 'UPS_SHIPPING'
                              ? t(
                                  'Entrega / Pago · En camino hacia ti por UPS',
                                  'Delivery / Payment · Heading to You via UPS'
                                )
                              : t('Entrega / Pago', 'Delivery / Payment')}
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                          {order.fulfillmentMethod === 'LOCAL_PICKUP'
                            ? t(
                                'Nuestro técnico va rumbo a tu casa con tu equipo reparado para recibir el pago y entregarte tu recibo impreso con espacio de firma para confirmar la entrega (una copia digital quedará guardada en tu orden).',
                                'Our technician is heading to your home with your repaired device to collect payment and provide your printed receipt with a signature line for delivery confirmation (a digital copy will stay archived on your order).'
                              )
                            : t(
                                'Tu dispositivo está listo para entrega y cobro final con recibo impreso con espacio de firma para confirmar la entrega (copia digital guardada en tu orden).',
                                'Your device is ready for final delivery and payment with a printed receipt featuring a delivery signature line (digital copy archived on your order).'
                              )}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">
                      {order.fulfillmentMethod === 'LOCAL_PICKUP'
                        ? t('Entrega · Taller → Casa', 'Delivery · Lab → Home')
                        : order.fulfillmentMethod === 'UPS_SHIPPING'
                          ? t('UPS · En camino', 'UPS · On the way')
                          : t('Entrega / Pago', 'Delivery / Payment')}
                    </span>
                  </div>

                  {order.fulfillmentMethod === 'LOCAL_PICKUP' ? (
                    <FulfillmentSceneAnimation
                      method="LOCAL_PICKUP"
                      workshopAddress={workshopAddress}
                      localPickupPhase="delivery"
                    />
                  ) : order.fulfillmentMethod === 'UPS_SHIPPING' ? (
                    <FulfillmentSceneAnimation
                      method="UPS_SHIPPING"
                      workshopAddress={workshopAddress}
                      upsPhase="delivery"
                    />
                  ) : (
                    <FulfillmentSceneAnimation
                      method="OMAHA_DROPOFF"
                      workshopAddress={workshopAddress}
                    />
                  )}

                  <div className="space-y-1.5 rounded-2xl border border-snap-green-border bg-slate-50 p-4 text-xs">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                      {t('Resumen de Pago al Entregar', 'Payment Breakdown on Delivery')}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-slate-600">
                      <span>{t('Costo del arreglo:', 'Repair cost:')}</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${formatUsd(breakdown.repairCostUsd)} USD
                      </span>
                    </div>
                    {(breakdown.travelFeeUsd > 0 || order.fulfillmentMethod === 'LOCAL_PICKUP') && (
                      <div className="flex items-center justify-between text-slate-600">
                        <span>{t('Costo de viaje:', 'Travel fee:')}</span>
                        <span className="font-mono font-bold text-slate-900">
                          ${formatUsd(breakdown.travelFeeUsd)} USD
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-slate-700">
                      <span className="font-bold">{t('Subtotal:', 'Subtotal:')}</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${formatUsd(breakdown.subtotalUsd)} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>{t('Taxes (7%):', 'Sales Tax (7%):')}</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${formatUsd(breakdown.taxAmountUsd)} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t-2 border-snap-green-border pt-2 text-sm font-black text-slate-950">
                      <span>{t('TOTAL A PAGAR', 'TOTAL DUE')}</span>
                      <span className="font-mono text-base text-snap-green-dark">
                        ${formatUsd(breakdown.totalUsd)} USD
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          <MobileCollapsibleCard
            title={t('Línea de Tiempo Completa', 'Full Stage Timeline')}
            badge={
              <span className="rounded-full bg-snap-green-soft px-2 py-0.5 text-[10px] font-extrabold text-snap-green-dark">
                {stageProgress.stepNumber}/{stageProgress.total}
              </span>
            }
            className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-kickoff md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none"
          >
            <TrackingPipeline order={order} onOrderUpdated={setOrder} />
          </MobileCollapsibleCard>
          {order.evaluationStatus !== 'PENDING_EVALUATION' && (
            <MobileCollapsibleCard
              title={t('Plan Técnico de Reparación', 'Technical Repair Plan')}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-kickoff md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none"
            >
              <RepairPlanShowcase
                diagnostic={order.diagnostic}
                device={order.device}
                deviceLabel={`${getCategoryLabel(order.device.category, locale)} · ${order.device.brand} ${order.device.model}`}
                showTrustStrip={false}
              />
            </MobileCollapsibleCard>
          )}
        </div>

        <div
          className={`${
            mobileTab === 'details' ? 'block' : 'hidden'
          } space-y-4 md:block md:space-y-5 lg:col-span-4`}
        >
          {/* Información del Cliente */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Información del Cliente', 'Client Information')}
            </p>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <UserIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('Nombre', 'Name')}
                  </p>
                  <p className="truncate text-sm font-extrabold text-slate-950">
                    {order.customerName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <Mail className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('Correo electrónico', 'Email')}
                  </p>
                  <a
                    href={`mailto:${order.customerEmail}`}
                    className="block truncate font-bold text-slate-900 hover:text-snap-green-dark hover:underline"
                  >
                    {order.customerEmail}
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <Phone className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('Teléfono', 'Phone')}
                  </p>
                  {order.customerPhone ? (
                    <a
                      href={`tel:${order.customerPhone}`}
                      className="font-bold text-slate-900 hover:text-snap-green-dark hover:underline"
                    >
                      {order.customerPhone}
                    </a>
                  ) : (
                    <p className="font-medium text-slate-500">
                      {t('No registrado', 'Not provided')}
                    </p>
                  )}
                </div>
              </div>

              {order.shippingAddress && (
                <div className="flex items-start gap-2.5 border-t border-slate-100 pt-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {t('Dirección de Envío', 'Shipping Address')}
                    </p>
                    <p className="font-semibold text-slate-800">
                      {order.shippingAddress.streetAddress}
                    </p>
                    <p className="text-slate-500">
                      {order.shippingAddress.city}, {order.shippingAddress.state}{' '}
                      {order.shippingAddress.zipCode}
                    </p>
                  </div>
                </div>
              )}

              {getDisplayTechnicianName(order) && (
                <div className="flex items-center gap-2 rounded-xl border border-snap-green-border bg-snap-green-soft/60 px-3 py-2 text-[11px] font-bold text-snap-green-deep">
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t('Técnico asignado:', 'Assigned technician:')}{' '}
                    {getDisplayTechnicianName(order)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Número de Orden para el cliente (los códigos de barras internos son exclusivos del taller) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Número de Orden', 'Order Number')}
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="font-mono text-lg font-black tracking-wide text-slate-950">
                {order.orderNumber}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyOrderNumber(order.orderNumber)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
              >
                {copiedOrderNum ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-snap-green-dark" />
                    {t('Copiado', 'Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {t('Copiar', 'Copy')}
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {t(
                'Usa este número para consultar el estado de tu equipo en cualquier momento.',
                'Use this number to check your device status anytime.'
              )}
            </p>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Equipo Registrado', 'Registered Device')}
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-slate-950">
              {order.device.brand} {order.device.model}
            </h2>
            <p className="text-xs font-semibold text-snap-green-dark">
              {getCategoryLabel(order.device.category, locale)}
              {order.device.serialNumber ? ` · S/N: ${order.device.serialNumber}` : ''}
            </p>

            <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
              <div>
                <p className="font-bold text-slate-500">
                  {t('Falla reportada / evaluada:', 'Reported / evaluated issue:')}
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {localizeDiagnosticForDisplay(order.diagnostic, locale, order.device).suspectedFault}
                </p>
              </div>
              {order.diagnostic.technicianNotes && (
                <div className="rounded-xl border border-snap-green-border bg-snap-green-soft/60 p-3">
                  <p className="flex items-center gap-1 font-bold text-snap-green-deep">
                    <Wrench className="h-3.5 w-3.5" />
                    {t('Nota del Técnico:', 'Technician Note:')}
                  </p>
                  <p className="mt-0.5 text-slate-800">
                    {order.diagnostic.technicianNotes}
                  </p>
                </div>
              )}
              {order.evaluationStatus === 'PENDING_EVALUATION' ? (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">
                    {t('Cotización', 'Quote')}
                  </span>
                  <span className="font-bold text-amber-600">
                    {t('En evaluación técnica', 'Under technical evaluation')}
                  </span>
                </div>
              ) : order.quote.finalPriceUsd ? (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">
                    {t('Precio de Reparación Confirmado', 'Confirmed Repair Price')}
                  </span>
                  <span className="text-sm font-black text-snap-green-dark">
                    ${order.quote.finalPriceUsd} USD
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">
                    {t('Cotización Estimada', 'Estimated Quote')}
                  </span>
                  <span className="font-bold text-slate-950">
                    ${order.quote.minPriceUsd} – ${order.quote.maxPriceUsd} USD
                  </span>
                </div>
              )}
              {order.fulfillmentMethod === 'LOCAL_PICKUP' &&
                order.localPickup?.feeUsd !== undefined && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t('Recogida y Entrega Local', 'Local Pickup & Delivery')}
                    </span>
                    <span className="font-bold text-slate-950">
                      ${order.localPickup.feeUsd} USD
                    </span>
                  </div>
                )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{t('Estado Cotización', 'Quote Status')}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-800">
                  {order.quote.status === 'APPROVED'
                    ? t('Aprobada', 'Approved')
                    : order.quote.status === 'REJECTED'
                      ? t('Rechazada', 'Rejected')
                      : order.quote.status === 'AWAITING_CLIENT'
                        ? t('Esperando Aprobación', 'Awaiting Approval')
                        : t('Estimada', 'Estimated')}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-kickoff">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Logística y Taller', 'Logistics & Workshop')}
            </p>
            <div className="mt-3 space-y-2 text-slate-700">
              {order.fulfillmentMethod === 'UPS_SHIPPING' && order.shippingLabel ? (
                <>
                  <p className="flex items-center gap-1.5 font-bold text-slate-950">
                    <Package className="h-4 w-4 text-snap-green-dark" />
                    {t('UPS Ground Prepagado', 'UPS Ground Prepaid')}
                  </p>
                  <p className="font-mono text-[11px] text-slate-600">
                    {t('Guía:', 'Tracking:')}{' '}
                    {order.upsDispatch?.trackingNumber || order.shippingLabel.upsTrackingNumber}
                  </p>
                  <p
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      upsTrackingSubmitted
                        ? 'bg-snap-green-soft text-snap-green-deep'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {upsTrackingSubmitted
                      ? t('Paquete enviado · Rastreo confirmado', 'Package shipped · Tracking confirmed')
                      : t('Pendiente de envío', 'Pending drop-off')}
                  </p>
                </>
              ) : order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup ? (
                <>
                  <p className="flex items-center gap-1.5 font-bold text-slate-950">
                    <MapPin className="h-4 w-4 text-snap-green-dark" />
                    {t('Retiro y Entrega Local', 'Local Pickup & Delivery')}
                  </p>
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                    <p>
                      <strong className="text-slate-800">{t('Recogida:', 'Pickup:')}</strong>{' '}
                      {order.localPickup.pickupAddress.streetAddress},{' '}
                      {order.localPickup.pickupAddress.city},{' '}
                      {order.localPickup.pickupAddress.state}{' '}
                      {order.localPickup.pickupAddress.zipCode}
                    </p>
                    <p>
                      <strong className="text-slate-800">{t('Entrega:', 'Delivery:')}</strong>{' '}
                      {order.localPickup.deliveryAddress.streetAddress},{' '}
                      {order.localPickup.deliveryAddress.city},{' '}
                      {order.localPickup.deliveryAddress.state}{' '}
                      {order.localPickup.deliveryAddress.zipCode}
                    </p>
                    {order.localPickup.feeUsd !== undefined && (
                      <p className="font-bold text-snap-green-dark">
                        {t('Tarifa acordada:', 'Agreed fee:')} ${order.localPickup.feeUsd} USD
                      </p>
                    )}
                  </div>
                  {order.localPickup.status === 'AWAITING_CLIENT_ACCEPTANCE' && (
                    <Link
                      href={`/diagnose?order=${encodeURIComponent(order.orderNumber)}`}
                      className="mt-1 inline-flex w-full items-center justify-center rounded-xl bg-snap-green px-3 py-2 text-[11px] font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                    >
                      {t('Aceptar Tarifa Local y Continuar', 'Accept Local Fee & Continue')}
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <p className="flex items-center gap-1.5 font-bold text-slate-950">
                    <MapPin className="h-4 w-4 text-snap-green-dark" />
                    {order.fulfillmentMethod === 'LOCAL_PICKUP'
                      ? t('Retiro y Entrega Local', 'Local Pickup & Delivery')
                      : `${t('Visita en el Taller', 'Workshop Visit')} · ${formatWorkshopShortLocation(workshopAddress)}`}
                  </p>
                  <p className="text-slate-500">
                    {`${workshopAddress.facilityName} · ${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}`}
                  </p>
                </>
              )}
              {order.fulfillmentMethod === 'UPS_SHIPPING' && order.shippingLabel && (
                <p className="text-slate-500">
                  {`${order.shippingLabel.toFacilityName} · ${order.shippingLabel.toAddress}, ${order.shippingLabel.toCityStateZip}`}
                </p>
              )}
              {order.diagnostic.microsolderingLikely && (
                <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Cpu className="h-3.5 w-3.5 text-snap-green-dark" />
                  {t('Requisito técnico:', 'Technical requirement:')}{' '}
                  <span className="font-bold text-snap-green-dark">
                    {t('Microsoldadura', 'Microsoldering')}
                  </span>
                </p>
              )}
              {canChangeFulfillment && (
                <Link
                  href={changeDeliveryHref}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-[11px] font-extrabold text-slate-900 transition hover:border-snap-green hover:bg-snap-green-soft"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-snap-green-dark" />
                  {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

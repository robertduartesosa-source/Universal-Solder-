'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  ScanBarcode,
  ArrowLeft,
  ArrowRight,
  Clock,
  CheckCircle2,
  UserCircle2,
  Package,
  PackageCheck,
  BellRing,
  RefreshCw,
  UserCheck,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import EmailVerificationGate from '@/components/EmailVerificationGate';
import PhoneVerificationGate from '@/components/PhoneVerificationGate';
import { MobileSegmentedTabs } from '@/components/MobileAppPrimitives';
import { apiFetch } from '@/lib/api-client';
import { subscribeToOrdersSync } from '@/lib/live-sync';
import {
  computeMaintenanceState,
  formatMaintenanceDate,
  formatMaintenanceInterval,
  isOrderEligibleForClientMaintenance,
} from '@/lib/maintenance';
import { getDisplayTechnicianName, getStageProgress } from '@/lib/stages';
import { canClientChangeFulfillment } from '@/lib/warranty';
import { localizeDiagnosticForDisplay } from '@/lib/repair-plan';
import type { RepairOrder } from '@/types/snapfix';

function ClientDashboardContent() {
  const router = useRouter();
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const { locale, t } = useLanguage();

  const [orders, setOrders] = useState<RepairOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [togglingRecurringOrder, setTogglingRecurringOrder] = useState<string | null>(null);
  const [mobileOrderTab, setMobileOrderTab] = useState<'active' | 'done' | 'all'>('active');
  const [expandedMobileOrder, setExpandedMobileOrder] = useState<string | null>(null);
  const versionSigRef = useRef<string | null>(null);

  // Verificación de correo: instantánea si la sesión del servidor ya confirma emailVerified
  const [checkingEmailStatus, setCheckingEmailStatus] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function verifyClientEmailAccess() {
      if (authLoading) return;

      // Si no hay usuario, es staff, es cuenta Google/Teléfono/Anónima o el servidor ya confirmó emailVerified: 0ms
      if (
        !user ||
        user.role !== 'CLIENT' ||
        user.authProvider === 'google' ||
        user.authProvider === 'phone' ||
        user.authProvider === 'anonymous' ||
        user.emailVerified !== false
      ) {
        if (active) {
          setUnverifiedEmail(null);
          setCheckingEmailStatus(false);
        }
        return;
      }

      // Solo recarga Firebase Auth en el cliente si la sesión indica correo pendiente de verificación
      setCheckingEmailStatus(true);
      try {
        const { reloadFirebaseEmailVerification } = await import('@/lib/firebase-client');
        const fbStatus = await reloadFirebaseEmailVerification();
        if (!active) return;

        if (
          fbStatus.hasUser &&
          !fbStatus.isAutoVerifiedProvider &&
          !fbStatus.emailVerified
        ) {
          setUnverifiedEmail(fbStatus.email || user.email || '');
          setCheckingEmailStatus(false);
          return;
        }
      } catch {
        // Continúa con verificación de sesión de servidor
      }

      if (active) {
        setUnverifiedEmail(user.email);
        setCheckingEmailStatus(false);
      }
    }

    void verifyClientEmailAccess();
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const needsPhoneVerification = Boolean(
    user && user.role === 'CLIENT' && !user.phoneVerified
  );

  const fetchClientOrders = useCallback(
    async (silent = false) => {
      if (!user || unverifiedEmail || checkingEmailStatus || needsPhoneVerification) return;
      if (!silent) setLoading(true);
      try {
        const sinceParam =
          silent && versionSigRef.current !== null
            ? `&sinceSig=${encodeURIComponent(versionSigRef.current)}`
            : '';
        const ordersRes = await apiFetch<{
          unchanged?: boolean;
          orders?: RepairOrder[];
          versionSig?: string;
        }>(`/api/orders?scope=mine&view=summary${sinceParam}`);
        if (ordersRes.unchanged || !ordersRes.orders) return;
        versionSigRef.current = ordersRes.versionSig ?? null;
        setOrders(ordersRes.orders);
      } catch {
        // mantiene el listado previo si falla un refresco silencioso
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [checkingEmailStatus, needsPhoneVerification, unverifiedEmail, user]
  );

  useEffect(() => {
    if (!user || unverifiedEmail || checkingEmailStatus || needsPhoneVerification) {
      setOrders([]);
      return;
    }
    void fetchClientOrders(false);
    return subscribeToOrdersSync({
      onSync: () => void fetchClientOrders(true),
      intervalMs: 5000,
    });
  }, [user, unverifiedEmail, checkingEmailStatus, needsPhoneVerification, fetchClientOrders]);

  async function handleToggleRecurringMaintenance(
    targetOrder: RepairOrder,
    nextValue: boolean
  ) {
    setTogglingRecurringOrder(targetOrder.orderNumber);
    try {
      const res = await apiFetch<{
        order: RepairOrder;
        spawnedOrder?: RepairOrder | null;
      }>(
        `/api/orders/${encodeURIComponent(targetOrder.orderNumber)}/recurring-maintenance`,
        {
          method: 'PATCH',
          body: JSON.stringify({ recurringEnabled: nextValue }),
        }
      );
      versionSigRef.current = null;
      setOrders((prev) => {
        const updatedList = prev.map((o) =>
          o.orderNumber === res.order.orderNumber ? res.order : o
        );
        if (res.spawnedOrder) {
          return [
            res.spawnedOrder,
            ...updatedList.filter(
              (o) => o.orderNumber !== res.spawnedOrder?.orderNumber
            ),
          ];
        }
        return updatedList;
      });
    } catch {
      // mantiene el estado actual si falla
    } finally {
      setTogglingRecurringOrder(null);
    }
  }

  if (authLoading || checkingEmailStatus) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        {t('Cargando tu cuenta UniversSolder...', 'Loading your UniversSolder account...')}
      </div>
    );
  }

  // Bloqueo estricto si el correo no ha sido verificado
  if (unverifiedEmail) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-10rem)] items-center justify-center py-6">
        <EmailVerificationGate
          email={unverifiedEmail}
          mode="unverified"
          role="CLIENT"
          onVerified={async () => {
            setUnverifiedEmail(null);
            await refreshUser();
          }}
          onBack={async () => {
            await logout();
            router.push('/');
          }}
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
          <UserCircle2 className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-2xl font-black text-slate-950">
          {t('Inicia sesión para ver tus reparaciones', 'Sign in to view your repairs')}
        </h1>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/?portal=client&next=%2Fdashboard"
            className="rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
          >
            {t('Iniciar Sesión / Crear Cuenta', 'Sign In / Create Account')}
          </Link>
          <Link
            href="/track"
            className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            {t('Rastrear con Código', 'Track with Code')}
          </Link>
        </div>
      </div>
    );
  }

  // Bloqueo estricto si el cliente aún no ha verificado su teléfono móvil por SMS
  if (needsPhoneVerification) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-10rem)] items-center justify-center py-6">
        <PhoneVerificationGate
          initialPhone={user.phone}
          onVerified={async () => {
            await refreshUser();
          }}
          onBack={async () => {
            await logout();
            router.push('/');
          }}
        />
      </div>
    );
  }

  const activeClientOrders = orders.filter((o) => !o.deliveryConfirmation?.confirmed);
  const completedClientOrders = orders.filter((o) => Boolean(o.deliveryConfirmation?.confirmed));

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="truncate text-xl font-black tracking-tight text-slate-950 md:text-3xl">
          {t('Hola,', 'Hello,')} {user.name}
        </h1>

        <Link
          href="/diagnose"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-snap-green px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white md:gap-2 md:px-6 md:py-3 md:text-sm"
        >
          <Plus className="h-4 w-4" />
          <span className="md:hidden">{t('Nueva Orden', 'New Order')}</span>
          <span className="hidden md:inline">
            {t('Nueva Orden de Reparación', 'New Repair Order')}
          </span>
        </Link>
      </div>

      {!loading && orders.length > 0 && (
        <MobileSegmentedTabs
          activeKey={mobileOrderTab}
          onChange={setMobileOrderTab}
          tabs={[
            {
              key: 'active',
              label: t('Activas', 'Active'),
              count: activeClientOrders.length,
              highlight: activeClientOrders.length > 0,
            },
            {
              key: 'done',
              label: t('Finalizadas', 'Completed'),
              count: completedClientOrders.length,
            },
            {
              key: 'all',
              label: t('Todas', 'All'),
              count: orders.length,
            },
          ]}
        />
      )}

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {t('Consultando tus órdenes...', 'Loading your orders...')}
        </div>
      ) : (
        <>
          {orders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <Package className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-3 text-base font-bold text-slate-900">
                {t('Aún no tienes órdenes registradas', 'You have no repair orders yet')}
              </p>
              <Link
                href="/diagnose"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-snap-green px-5 py-2.5 text-xs font-extrabold text-slate-950"
              >
                {t('Crear Nueva Orden', 'Create New Order')}
              </Link>
            </div>
          ) : (
            <div className="grid gap-4">
              {orders.map((order) => {
                const stageProgress = getStageProgress(
                  order.currentStage,
                  order.fulfillmentMethod
                );
                const stageDef = stageProgress.stageDef;
                const needsApproval =
                  order.quote.status === 'AWAITING_CLIENT' &&
                  order.evaluationStatus !== 'FULFILLMENT_CONFIRMED';
                const maintenance = computeMaintenanceState(order);

                const evalStatus = order.evaluationStatus;
                const openInWizard =
                  evalStatus === 'PENDING_EVALUATION' ||
                  evalStatus === 'EVALUATION_APPROVED' ||
                  evalStatus === 'CLIENT_ACCEPTED';
                const cardHref = openInWizard
                  ? `/diagnose?order=${encodeURIComponent(order.orderNumber)}`
                  : `/track/${encodeURIComponent(order.orderNumber)}`;
                const isOrderDone = Boolean(order.deliveryConfirmation?.confirmed);
                const hiddenOnMobileTab =
                  (mobileOrderTab === 'active' && isOrderDone) ||
                  (mobileOrderTab === 'done' && !isOrderDone);
                const isMobileExpanded = expandedMobileOrder === order.orderNumber;
                const assignedTech = getDisplayTechnicianName(order);
                const progressPct = isOrderDone
                  ? 100
                  : Math.round((stageProgress.stepNumber / Math.max(1, stageProgress.total)) * 100);

                return (
                  <div
                    key={order.orderNumber}
                    className={`${
                      hiddenOnMobileTab ? 'hidden md:block' : 'block'
                    } group rounded-2xl border border-slate-200 bg-white p-3.5 shadow-kickoff transition hover:border-snap-green hover:shadow-kickoff-hover md:rounded-3xl md:p-6`}
                  >
                    {/* Tarjeta compacta desplegable EXCLUSIVA para teléfono (< 768px) */}
                    <div className="md:hidden">
                      <div className="flex items-start justify-between gap-2.5">
                        <Link href={cardHref} className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                              <ScanBarcode className="h-3 w-3 text-snap-green" />
                              {order.orderNumber}
                            </span>
                            {isOrderDone ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                                <PackageCheck className="h-3 w-3" />
                                {t('Finalizado', 'Done')}
                              </span>
                            ) : evalStatus === 'EVALUATION_APPROVED' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                                {t('Revisar Oferta', 'Review Offer')}
                              </span>
                            ) : evalStatus === 'PENDING_EVALUATION' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                                {t('En Evaluación', 'Evaluating')}
                              </span>
                            ) : (
                              <span className="rounded-full bg-snap-green-soft px-2 py-0.5 text-[10px] font-bold text-snap-green-dark">
                                {`${stageProgress.stepNumber}/${stageProgress.total} · ${locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel}`}
                              </span>
                            )}
                          </div>
                          <h2 className="mt-1.5 truncate text-base font-extrabold text-slate-950">
                            {order.device.brand} {order.device.model}
                          </h2>
                        </Link>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMobileOrder((prev) =>
                                prev === order.orderNumber ? null : order.orderNumber
                              )
                            }
                            aria-expanded={isMobileExpanded}
                            aria-label={t('Ver detalles', 'Toggle details')}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:scale-90"
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform duration-200 ${
                                isMobileExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          <Link
                            href={cardHref}
                            aria-label={t('Abrir orden', 'Open order')}
                            className="flex h-9 w-9 items-center justify-center rounded-xl bg-snap-green text-slate-950 active:scale-90"
                          >
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </div>

                      {/* Barra delgada de progreso */}
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-snap-green transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>

                      {isMobileExpanded && (
                        <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 text-xs">
                          <p className="text-slate-600">
                            {evalStatus === 'PENDING_EVALUATION'
                              ? t(
                                  'Evaluando dispositivo...',
                                  'Evaluating device...'
                                )
                              : localizeDiagnosticForDisplay(order.diagnostic, locale, order.device)
                                  .suspectedFault}
                          </p>
                          <div className="flex items-center justify-between rounded-xl border border-snap-green-border bg-slate-50 px-3 py-2">
                            <span className="text-[11px] font-bold text-slate-500">
                              {t('Técnico:', 'Technician:')}
                            </span>
                            <span className="font-extrabold text-slate-950">
                              {assignedTech || t('Por asignar', 'Pending')}
                            </span>
                          </div>
                          <Link
                            href={cardHref}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-extrabold text-snap-green"
                          >
                            {t('Abrir Seguimiento Completo', 'Open Full Order')}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      )}
                    </div>

                    {/* Diseño completo de escritorio (>= 768px — 100% intacto en PC) */}
                    <Link href={cardHref} className="hidden md:block">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-white">
                            <ScanBarcode className="h-3.5 w-3.5 text-snap-green" />
                            {order.orderNumber}
                          </span>
                          {evalStatus === 'PENDING_EVALUATION' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                              <Clock className="h-3.5 w-3.5" />
                              {t('En Evaluación Técnica', 'Under Technical Evaluation')}
                            </span>
                          )}
                          {evalStatus === 'EVALUATION_APPROVED' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-3 py-1 text-xs font-extrabold text-slate-950">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('Evaluación Lista · Revisar Oferta', 'Evaluation Ready · Review Offer')}
                            </span>
                          )}
                          {evalStatus === 'CLIENT_ACCEPTED' &&
                            order.localPickup?.status === 'AWAITING_TECH_QUOTE' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                                <Clock className="h-3.5 w-3.5" />
                                {t('Esperando Tarifa Recogida/Entrega', 'Awaiting Pickup/Delivery Fee')}
                              </span>
                            )}
                          {evalStatus === 'CLIENT_ACCEPTED' &&
                            order.localPickup?.status === 'AWAITING_CLIENT_ACCEPTANCE' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-3 py-1 text-xs font-extrabold text-slate-950">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t('Tarifa Local Lista · Aceptar', 'Local Fee Ready · Accept')}
                              </span>
                            )}
                          {evalStatus === 'CLIENT_ACCEPTED' &&
                            order.localPickup?.status !== 'AWAITING_TECH_QUOTE' &&
                            order.localPickup?.status !== 'AWAITING_CLIENT_ACCEPTANCE' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-extrabold text-snap-green-deep">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t('Oferta Aceptada · Elegir Entrega', 'Offer Accepted · Choose Delivery')}
                              </span>
                            )}
                          {evalStatus === 'CLIENT_REJECTED' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-3 py-1 text-xs font-extrabold text-red-700">
                              {t('Oferta Rechazada', 'Offer Declined')}
                            </span>
                          )}
                          {order.orderKind === 'RECURRING_MAINTENANCE' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                              <RefreshCw className="h-3.5 w-3.5" />
                              {t('Mantenimiento Recurrente', 'Recurring Maintenance')}
                            </span>
                          )}
                          {order.deliveryConfirmation?.confirmed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-3 py-1 text-xs font-extrabold text-slate-950">
                              <PackageCheck className="h-3.5 w-3.5" />
                              {t('Entregado / Finalizado', 'Delivered / Completed')}
                            </span>
                          ) : (
                            <span className="rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
                              {`${t('Etapa', 'Stage')} ${stageProgress.stepNumber}/${stageProgress.total} · ${locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel}`}
                            </span>
                          )}
                          {needsApproval && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                              <Clock className="h-3.5 w-3.5" />
                              {t('Aprobación Pendiente', 'Approval Needed')}
                            </span>
                          )}
                        </div>
                        <h2 className="pt-1 text-lg font-extrabold text-slate-950">
                          {order.device.brand} {order.device.model}
                        </h2>
                        <p className="line-clamp-1 text-xs text-slate-600">
                          {evalStatus === 'PENDING_EVALUATION'
                            ? t(
                                'Tu dispositivo está siendo evaluado por nuestros técnicos · Resultado en breve',
                                'Your device is being evaluated by our technicians · Results coming shortly'
                              )
                            : localizeDiagnosticForDisplay(order.diagnostic, locale, order.device)
                                .suspectedFault}
                        </p>
                      </div>

                      <div className="flex items-center gap-3.5">
                        {(() => {
                          const assignedTech = getDisplayTechnicianName(order);
                          return (
                            <div className="flex items-center gap-3 rounded-2xl border border-snap-green-border bg-slate-50 px-3.5 py-2.5">
                              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                                {assignedTech ? (
                                  <UserCheck className="h-6 w-6" />
                                ) : (
                                  <Clock className="h-6 w-6" />
                                )}
                              </span>
                              <div className="text-left">
                                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                  {t('Técnico asignado', 'Assigned Technician')}
                                </p>
                                <p className="text-sm font-extrabold text-slate-950 sm:text-base">
                                  {assignedTech ||
                                    t('Por asignar', 'Pending assignment')}
                                </p>
                              </div>
                            </div>
                          );
                        })()}
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 transition group-hover:bg-snap-green group-hover:text-slate-950">
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </div>
                    </div>
                    </Link>

                    {/* Acceso rápido para cambiar método de entrega mientras el paquete no haya sido recogido, enviado ni recibido */}
                    {canClientChangeFulfillment(order) &&
                      evalStatus === 'FULFILLMENT_CONFIRMED' && (
                        <div
                          className={`${
                            isMobileExpanded ? 'flex' : 'hidden'
                          } mt-3 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 md:flex`}
                        >
                          <span className="text-[11px] font-semibold text-slate-500">
                            {order.fulfillmentMethod === 'UPS_SHIPPING'
                              ? t('Envío UPS · Pendiente de número de rastreo', 'UPS Shipping · Pending tracking number')
                              : order.fulfillmentMethod === 'LOCAL_PICKUP'
                                ? t('Retiro Local · Pendiente de recogida', 'Local Pickup · Pending pickup')
                                : t('Visita en el Taller · Pendiente de entrega', 'Workshop Visit · Pending drop-off')}
                          </span>
                          <Link
                            href={`/diagnose?order=${encodeURIComponent(order.orderNumber)}&editDelivery=1`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-extrabold text-slate-900 transition hover:border-snap-green hover:bg-snap-green-soft"
                          >
                            <ArrowLeft className="h-3.5 w-3.5 text-snap-green-dark" />
                            {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                          </Link>
                        </div>
                      )}

                    {/* Recordatorio de mantenimiento recurrente integrado dentro de la misma orden */}
                    {isOrderEligibleForClientMaintenance(order) &&
                      !order.maintenanceAlert?.spawnedOrderNumber && (
                        <div
                          className={`${
                            isMobileExpanded ? 'flex' : 'hidden'
                          } mt-3 flex-wrap items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 md:mt-4 md:flex md:px-4 md:py-3 ${
                            maintenance.recurringEnabled
                              ? 'border-snap-green-border bg-snap-green-soft/45'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                maintenance.recurringEnabled
                                  ? 'bg-snap-green text-slate-950'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              <BellRing className="h-4 w-4" />
                            </span>
                            <div>
                              <p className="text-xs font-extrabold text-slate-950">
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
                              <p className="text-[11px] font-semibold text-slate-600">
                                {formatMaintenanceInterval(
                                  maintenance.originalIntervalDays,
                                  locale
                                )}
                                {order.maintenanceAlert?.scheduledFor &&
                                  ` · ${t('Próximo:', 'Next:')} ${formatMaintenanceDate(
                                    order.maintenanceAlert.scheduledFor,
                                    locale
                                  )}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span className="text-[11px] font-extrabold text-slate-700">
                              {togglingRecurringOrder === order.orderNumber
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
                              disabled={togglingRecurringOrder === order.orderNumber}
                              onClick={() =>
                                void handleToggleRecurringMaintenance(
                                  order,
                                  !maintenance.recurringEnabled
                                )
                              }
                              className={`relative inline-flex h-6 shrink-0 cursor-pointer items-center rounded-full border transition focus:outline-none focus:ring-2 focus:ring-snap-green/40 disabled:opacity-60 ${
                                maintenance.recurringEnabled
                                  ? 'border-snap-green bg-snap-green'
                                  : 'border-slate-300 bg-slate-200'
                              }`}
                              style={{ width: '2.75rem' }}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full shadow-sm transition ${
                                  maintenance.recurringEnabled
                                    ? 'translate-x-5 bg-slate-950'
                                    : 'translate-x-1 bg-slate-400'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DashboardLoadingFallback() {
  const { t } = useLanguage();
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
      {t('Cargando tu cuenta UniversSolder...', 'Loading your UniversSolder account...')}
    </div>
  );
}

export default function ClientDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoadingFallback />}>
      <ClientDashboardContent />
    </Suspense>
  );
}

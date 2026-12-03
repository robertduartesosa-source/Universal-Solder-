'use client';

import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DollarSign,
  Hand,
  Sparkles,
  UserCheck,
  ArrowRight,
  X,
} from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { getCategoryLabel } from '@/lib/stages';
import {
  isHomepageOnlineQuote,
  type BrowserNotificationState,
} from '@/lib/quote-notifications';
import type { RepairOrder } from '@/types/snapfix';

type QuoteSubFilter = 'ALL' | 'PENDING_EVALUATION' | 'EVALUATION_APPROVED' | 'CLIENT_ACCEPTED';

interface PendingQuotesSectionProps {
  quotes: RepairOrder[];
  loading: boolean;
  selectedOrderNumber?: string | null;
  isTech: boolean;
  currentUserId?: string;
  claimingOrderNumber?: string | null;
  notificationPermission: BrowserNotificationState;
  alertsEnabled: boolean;
  pushSubscribed?: boolean;
  pushBusy?: boolean;
  pushNotice?: string | null;
  iosNeedsInstallHint?: boolean;
  recentIncomingQuotes: RepairOrder[];
  onEnableNotifications: () => void;
  onToggleAlertsEnabled: () => void;
  onTestNotification: () => void;
  onDismissIncoming: (orderNumber: string) => void;
  onSelectQuote: (order: RepairOrder) => void;
  onClaimAndOpenQuote: (order: RepairOrder) => void;
}

function formatRelativeAge(isoDate: string, locale: 'es' | 'en'): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return locale === 'en' ? 'Just now' : 'Hace un momento';
  if (mins < 60) return locale === 'en' ? `${mins}m ago` : `Hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return locale === 'en' ? `${hrs}h ago` : `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return locale === 'en' ? `${days}d ago` : `Hace ${days} d`;
}

export default function PendingQuotesSection({
  quotes,
  loading,
  selectedOrderNumber,
  isTech,
  currentUserId,
  claimingOrderNumber,
  notificationPermission,
  alertsEnabled,
  pushSubscribed = false,
  pushBusy = false,
  pushNotice = null,
  iosNeedsInstallHint = false,
  recentIncomingQuotes,
  onEnableNotifications,
  onToggleAlertsEnabled,
  onTestNotification,
  onDismissIncoming,
  onSelectQuote,
  onClaimAndOpenQuote,
}: PendingQuotesSectionProps) {
  const { locale, t } = useLanguage();
  const [subFilter, setSubFilter] = useState<QuoteSubFilter>('ALL');

  const counts = useMemo(() => {
    let pendingEval = 0;
    let awaitingClient = 0;
    let accepted = 0;
    for (const q of quotes) {
      if (q.evaluationStatus === 'PENDING_EVALUATION') pendingEval += 1;
      else if (q.evaluationStatus === 'EVALUATION_APPROVED') awaitingClient += 1;
      else if (q.evaluationStatus === 'CLIENT_ACCEPTED') accepted += 1;
    }
    return { pendingEval, awaitingClient, accepted };
  }, [quotes]);

  const visibleQuotes = useMemo(() => {
    const filtered =
      subFilter === 'ALL'
        ? quotes
        : quotes.filter((q) => q.evaluationStatus === subFilter);
    // Prioriza las que están "Por Cotizar" (PENDING_EVALUATION) primero, luego las más recientes
    return [...filtered].sort((a, b) => {
      const rank = (o: RepairOrder) =>
        o.evaluationStatus === 'PENDING_EVALUATION'
          ? 0
          : o.evaluationStatus === 'CLIENT_ACCEPTED'
            ? 1
            : 2;
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [quotes, subFilter]);

  return (
    <section
      aria-label={t('Cotizaciones Pendientes', 'Pending Quotes')}
      className="rounded-3xl border-2 border-snap-green-border bg-white p-4 shadow-kickoff md:p-6"
    >
      {/* Cabecera grande con contadores y control de Notificaciones del Navegador */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm">
            <ClipboardCheck className="h-6 w-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-slate-950 sm:text-2xl">
                {t('Cotizaciones Pendientes', 'Pending Online Quotes')}
              </h2>
              <span className="rounded-full bg-snap-green px-2.5 py-0.5 text-xs font-black text-slate-950">
                {quotes.length}
              </span>
              {counts.pendingEval > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                  <Clock className="h-3 w-3" />
                  {counts.pendingEval} {t('por cotizar', 'to quote')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Control de Notificaciones Push en Segundo Plano (llegan incluso con app/navegador cerrados) */}
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            {(notificationPermission === 'default' ||
              (notificationPermission === 'granted' && alertsEnabled && !pushSubscribed)) && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={onEnableNotifications}
                className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <BellRing className="h-4 w-4" />
                {pushBusy
                  ? t('Activando Push...', 'Enabling Push...')
                  : t('Activar Push en este Teléfono', 'Enable Background Phone Push')}
              </button>
            )}

            {notificationPermission === 'granted' && (pushSubscribed || !alertsEnabled) && (
              <>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={onToggleAlertsEnabled}
                  className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-extrabold transition disabled:opacity-60 ${
                    alertsEnabled
                      ? 'border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                >
                  {alertsEnabled ? (
                    <>
                      <Bell className="h-3.5 w-3.5" />
                      {pushSubscribed
                        ? t('Push en 2do Plano Activo', 'Background Push Active')
                        : t('Notificaciones Activas', 'Notifications Active')}
                    </>
                  ) : (
                    <>
                      <BellOff className="h-3.5 w-3.5" />
                      {t('Push Pausado', 'Push Paused')}
                    </>
                  )}
                </button>
                {alertsEnabled && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={onTestNotification}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-60"
                  >
                    {t('Probar Push', 'Test Push')}
                  </button>
                )}
              </>
            )}

            {notificationPermission === 'denied' && (
              <span
                title={t(
                  'Habilita las notificaciones en la configuración del sitio en tu navegador.',
                  'Enable notifications in your browser site settings.'
                )}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900"
              >
                <BellOff className="h-3.5 w-3.5" />
                {t('Notificaciones bloqueadas en navegador', 'Blocked in browser settings')}
              </span>
            )}

            {notificationPermission === 'unsupported' && (
              <span className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-600">
                <Bell className="h-3.5 w-3.5 text-snap-green-dark" />
                {iosNeedsInstallHint
                  ? t(
                      'En iPhone: instala la app en Inicio para Push',
                      'On iPhone: Add to Home Screen for Push'
                    )
                  : t('Alertas en pantalla activas', 'On-screen alerts active')}
              </span>
            )}
          </div>

          {pushNotice && (
            <p className="max-w-xs text-[11px] font-semibold text-snap-green-deep sm:text-right">
              {pushNotice}
            </p>
          )}
          {iosNeedsInstallHint && notificationPermission !== 'unsupported' && (
            <p className="max-w-xs text-[11px] font-medium text-amber-800 sm:text-right">
              {t(
                'En iPhone, abre UniversSolder desde tu pantalla de inicio (Compartir → Añadir a inicio) para recibir Push con la app cerrada.',
                'On iPhone, open UniversSolder from your Home Screen (Share → Add to Home Screen) to receive Push while closed.'
              )}
            </p>
          )}
        </div>
      </div>

      {/* Aviso instantáneo en pantalla cada vez que entra una nueva cotización */}
      {recentIncomingQuotes.length > 0 && (
        <div className="mt-4 space-y-2">
          {recentIncomingQuotes.map((incoming) => (
            <div
              key={incoming.orderNumber}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-snap-green bg-snap-green-soft/60 px-4 py-3"
            >
              <div className="flex items-center gap-2.5 text-xs">
                <BellRing className="h-4 w-4 shrink-0 text-snap-green-dark" />
                <div>
                  <p className="font-black text-slate-950">
                    {t('¡Nueva cotización online recibida!', 'New online quote received!')}{' '}
                    <span className="font-mono text-snap-green-deep">{incoming.orderNumber}</span>
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {incoming.device.brand} {incoming.device.model} ·{' '}
                    {incoming.device.issueDescription.slice(0, 90)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDismissIncoming(incoming.orderNumber);
                    onSelectQuote(incoming);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-snap-green px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                >
                  {t('Cotizar ahora', 'Quote now')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismissIncoming(incoming.orderNumber)}
                  aria-label={t('Descartar aviso', 'Dismiss alert')}
                  className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-filtros de Cotizaciones Pendientes (deslizable horizontal en móvil) */}
      <div className="no-scrollbar mt-4 flex items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
        <button
          type="button"
          onClick={() => setSubFilter('ALL')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
            subFilter === 'ALL'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
          }`}
        >
          {t('Todas', 'All')} ({quotes.length})
        </button>
        <button
          type="button"
          onClick={() => setSubFilter('PENDING_EVALUATION')}
          className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
            subFilter === 'PENDING_EVALUATION'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
          }`}
        >
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          {t('Por Cotizar', 'Needs Quote')} ({counts.pendingEval})
        </button>
        <button
          type="button"
          onClick={() => setSubFilter('EVALUATION_APPROVED')}
          className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
            subFilter === 'EVALUATION_APPROVED'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
          }`}
        >
          <DollarSign className="h-3.5 w-3.5 text-snap-green-dark" />
          {t('Esperando Cliente', 'Awaiting Client')} ({counts.awaitingClient})
        </button>
        <button
          type="button"
          onClick={() => setSubFilter('CLIENT_ACCEPTED')}
          className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
            subFilter === 'CLIENT_ACCEPTED'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-snap-green-dark" />
          {t('Aceptadas (Eligiendo Entrega)', 'Accepted (Choosing Delivery)')} ({counts.accepted})
        </button>
      </div>

      {/* Cuadrícula grande de Cotizaciones Pendientes */}
      <div className="mt-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-xs font-semibold text-slate-500">
            {t('Cargando cotizaciones pendientes...', 'Loading pending quotes...')}
          </div>
        ) : visibleQuotes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <ClipboardCheck className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-extrabold text-slate-800">
              {t(
                'No hay cotizaciones pendientes en este momento',
                'No pending quotes right now'
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t(
                'Cada nueva solicitud hecha desde "Cotizar mi Equipo" aparecerá aquí al instante con notificación del navegador.',
                'Every new request from "Get a Repair Quote" will appear here instantly with a browser notification.'
              )}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleQuotes.map((item) => {
              const isSelected = selectedOrderNumber === item.orderNumber;
              const isOnlineShortcut = isHomepageOnlineQuote(item);
              const firstPhoto = item.device.photoDataUrls?.[0];
              const photoCount = item.device.photoDataUrls?.length ?? 0;
              const isOtherTech = Boolean(
                isTech &&
                  item.assignedTechnicianId &&
                  item.assignedTechnicianId !== currentUserId
              );
              const isUnclaimed = !item.assignedTechnicianId;
              const isClaimingThis = claimingOrderNumber === item.orderNumber;
              const quotedPrice = item.quote.finalPriceUsd ?? item.quote.minPriceUsd;

              return (
                <div
                  key={item.orderNumber}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectQuote(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectQuote(item);
                    }
                  }}
                  className={`flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border-2 text-left transition ${
                    isSelected
                      ? 'border-snap-green bg-snap-green-soft/45 ring-2 ring-snap-green/25'
                      : item.evaluationStatus === 'PENDING_EVALUATION'
                        ? 'border-amber-300 bg-white hover:border-snap-green hover:shadow-kickoff-hover'
                        : 'border-slate-200 bg-white hover:border-snap-green hover:shadow-kickoff-hover'
                  }`}
                >
                  <div>
                    {/* Vista previa de foto del equipo */}
                    <div className="relative h-36 w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                      {firstPhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={firstPhoto}
                          alt={`${item.device.brand} ${item.device.model}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400">
                          <Camera className="h-7 w-7" />
                          <span className="text-[11px] font-semibold">
                            {t('Sin foto adjunta', 'No photo attached')}
                          </span>
                        </div>
                      )}

                      <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-slate-950 px-2.5 py-0.5 font-mono text-[11px] font-black text-snap-green shadow-sm">
                          {item.orderNumber}
                        </span>
                        {isOnlineShortcut && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-black text-slate-950 shadow-sm">
                            <Sparkles className="h-3 w-3" />
                            {t('Cotización Online', 'Online Quote')}
                          </span>
                        )}
                      </div>

                      {photoCount > 0 && (
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          <Camera className="h-3 w-3 text-snap-green" />
                          {photoCount} {photoCount === 1 ? t('foto', 'photo') : t('fotos', 'photos')}
                        </span>
                      )}
                    </div>

                    {/* Contenido principal de la tarjeta */}
                    <div className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        {item.evaluationStatus === 'PENDING_EVALUATION' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                            <Clock className="h-3 w-3" />
                            {t('Por Cotizar', 'Needs Quote')}
                          </span>
                        ) : item.evaluationStatus === 'CLIENT_ACCEPTED' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[10px] font-extrabold text-snap-green-deep">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('Aceptada · Eligiendo Entrega', 'Accepted · Delivery Pending')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-extrabold text-sky-900 ring-1 ring-sky-200">
                            <DollarSign className="h-3 w-3" />
                            {t('Cotizada', 'Quoted')} · ${quotedPrice} USD
                          </span>
                        )}

                        <span className="text-[11px] font-semibold text-slate-400">
                          {formatRelativeAge(item.createdAt, locale)}
                        </span>
                      </div>

                      <div>
                        <p className="text-base font-black text-slate-950">
                          {item.device.brand} {item.device.model}
                        </p>
                        <p className="text-xs font-semibold text-slate-500">
                          {getCategoryLabel(item.device.category, locale)} · {item.customerName}
                        </p>
                      </div>

                      <p className="line-clamp-2 rounded-xl bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700">
                        {item.device.issueDescription}
                      </p>

                      {/* Estado de técnico asignado */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {item.assignedTechnicianId ? (
                          <>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                isOtherTech
                                  ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-200'
                                  : 'bg-snap-green-soft text-snap-green-deep'
                              }`}
                            >
                              <UserCheck className="h-3 w-3" />
                              {item.assignedTechnicianId === currentUserId
                                ? t('Reclamada · Tuya', 'Claimed · Yours')
                                : `${t('Reclamada:', 'Claimed:')} ${item.assignedTechnicianName}`}
                            </span>
                            {isOtherTech && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                                {t('Solo consulta', 'Read-only')}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                            <Clock className="h-3 w-3" />
                            {t('Disponible para cotizar', 'Available to quote')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Barra de acción inferior */}
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                    {isTech && isUnclaimed ? (
                      <button
                        type="button"
                        disabled={isClaimingThis}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClaimAndOpenQuote(item);
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                      >
                        <Hand className="h-3.5 w-3.5" />
                        {isClaimingThis
                          ? t('Reclamando...', 'Claiming...')
                          : t('Reclamar y Cotizar', 'Claim & Quote')}
                      </button>
                    ) : (
                      <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950">
                        {isOtherTech
                          ? t('Ver en Solo Consulta', 'View Read-Only')
                          : item.evaluationStatus === 'PENDING_EVALUATION'
                            ? t('Abrir y Cotizar', 'Open & Quote')
                            : t('Ver Cotización', 'View Quote')}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

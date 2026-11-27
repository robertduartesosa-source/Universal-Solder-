'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BellRing,
  Mail,
  Send,
  CalendarCheck2,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  AlertTriangle,
  Settings,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import { apiFetch } from '@/lib/api-client';
import {
  computeMaintenanceState,
  formatMaintenanceDate,
} from '@/lib/maintenance';
import type {
  MaintenanceAppointment,
  MaintenanceAppointmentStatus,
  MarketingEmailConfig,
  RepairOrder,
} from '@/types/snapfix';

interface MasterNotificationsResponse {
  dueAlerts: RepairOrder[];
  upcomingAlerts: RepairOrder[];
  completedAlerts: RepairOrder[];
  appointments: MaintenanceAppointment[];
  marketingConfig: MarketingEmailConfig;
  unreadCount: number;
  dueCount: number;
  pendingAppointmentsCount: number;
  autoSentCount: number;
}

interface MasterNotificationsPanelProps {
  onUnreadCountChange?: (count: number) => void;
  onOrderUpdated?: (order: RepairOrder) => void;
  onConfigureMarketingEmail?: () => void;
}

type InboxTab = 'due' | 'appointments' | 'upcoming' | 'completed';

export default function MasterNotificationsPanel({
  onUnreadCountChange,
  onOrderUpdated,
  onConfigureMarketingEmail,
}: MasterNotificationsPanelProps) {
  const router = useRouter();
  const { locale, t } = useLanguage();

  function openOrder(orderNumber: string) {
    router.push(`/track/${encodeURIComponent(orderNumber)}`);
  }

  const [tab, setTab] = useState<InboxTab>('due');
  const [data, setData] = useState<MasterNotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [mailtoLinks, setMailtoLinks] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadInbox = useCallback(
    async (autoSend = false) => {
      setLoading(true);
      try {
        const res = await apiFetch<MasterNotificationsResponse>(
          `/api/master-admin/notifications${autoSend ? '?autoSend=1' : ''}`
        );
        setData(res);
        onUnreadCountChange?.(res.unreadCount);
        if (res.autoSentCount > 0) {
          setFeedback({
            type: 'success',
            text: t(
              `Se enviaron automáticamente ${res.autoSentCount} aviso(s) de mantenimiento por correo desde ${res.marketingConfig.marketingEmail}.`,
              `Automatically sent ${res.autoSentCount} due maintenance email(s) from ${res.marketingConfig.marketingEmail}.`
            ),
          });
        }
      } catch (err) {
        setFeedback({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : t(
                  'No se pudo cargar la bandeja de notificaciones.',
                  'Could not load the notification inbox.'
                ),
        });
      } finally {
        setLoading(false);
      }
    },
    [onUnreadCountChange, t]
  );

  useEffect(() => {
    void loadInbox(true);
  }, [loadInbox]);

  async function handleSendEmail(order: RepairOrder) {
    setBusyKey(`send_${order.orderNumber}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        order: RepairOrder;
        deliveryMode: 'SMTP' | 'PORTAL_QUEUED';
        fromEmail: string;
        mailtoUrl?: string;
        message: string;
      }>('/api/master-admin/notifications/send', {
        method: 'POST',
        body: JSON.stringify({ orderNumber: order.orderNumber }),
      });
      if (res.mailtoUrl) {
        setMailtoLinks((prev) => ({
          ...prev,
          [order.orderNumber]: res.mailtoUrl!,
        }));
      }
      if (res.order) {
        onOrderUpdated?.(res.order);
      }
      setFeedback({
        type: 'success',
        text:
          res.deliveryMode === 'SMTP'
            ? t(
                `Correo de mantenimiento enviado a ${order.customerEmail} desde ${res.fromEmail}.`,
                `Maintenance email sent to ${order.customerEmail} from ${res.fromEmail}.`
              )
            : t(
                `Aviso registrado desde ${res.fromEmail} y visible en el portal del cliente. Agrega la contraseña de aplicación SMTP en Correo de Publicidad para envío automático directo, o usa "Abrir Correo".`,
                `Notice recorded from ${res.fromEmail} and live in the client portal. Add an SMTP App Password in Company Publicity Email for automatic direct dispatch, or click "Open Mail".`
              ),
      });
      await loadInbox(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo enviar el aviso por correo.',
                'Could not send email notice.'
              ),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCompleteAlert(order: RepairOrder) {
    setBusyKey(`done_${order.orderNumber}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/maintenance`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            enabled: true,
            intervalDays: order.maintenanceAlert?.intervalDays ?? 180,
            scheduledFor: order.maintenanceAlert?.scheduledFor,
            notes: order.maintenanceAlert?.notes,
            markCompleted: true,
          }),
        }
      );
      if (res.order) onOrderUpdated?.(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `Mantenimiento de la orden ${order.orderNumber} marcado como atendido.`,
          `Maintenance for order ${order.orderNumber} marked as completed.`
        ),
      });
      await loadInbox(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar el aviso.', 'Could not update alert.'),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAppointmentStatus(
    apt: MaintenanceAppointment,
    status: MaintenanceAppointmentStatus
  ) {
    setBusyKey(`apt_${apt.id}`);
    setFeedback(null);
    try {
      await apiFetch(`/api/maintenance-appointments/${encodeURIComponent(apt.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback({
        type: 'success',
        text:
          status === 'CONFIRMED'
            ? t(
                `Cita de ${apt.customerName} (${apt.orderNumber}) confirmada.`,
                `Appointment for ${apt.customerName} (${apt.orderNumber}) confirmed.`
              )
            : status === 'COMPLETED'
              ? t(
                  `Cita y mantenimiento de ${apt.orderNumber} marcados como completados.`,
                  `Appointment and maintenance for ${apt.orderNumber} marked as completed.`
                )
              : t(
                  `Cita de ${apt.customerName} cancelada.`,
                  `Appointment for ${apt.customerName} cancelled.`
                ),
      });
      await loadInbox(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar la cita.', 'Could not update appointment.'),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteAlert(order: RepairOrder) {
    setBusyKey(`del_alert_${order.orderNumber}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order?: RepairOrder }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/maintenance`,
        { method: 'DELETE' }
      );
      setConfirmDeleteKey(null);
      if (res.order) onOrderUpdated?.(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `Notificación de la orden ${order.orderNumber} eliminada.`,
          `Notification for order ${order.orderNumber} deleted.`
        ),
      });
      await loadInbox(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo eliminar la notificación.',
                'Could not delete notification.'
              ),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteAppointment(apt: MaintenanceAppointment) {
    setBusyKey(`del_apt_${apt.id}`);
    setFeedback(null);
    try {
      await apiFetch(
        `/api/maintenance-appointments/${encodeURIComponent(apt.id)}`,
        { method: 'DELETE' }
      );
      setConfirmDeleteKey(null);
      setFeedback({
        type: 'success',
        text: t(
          `Notificación de cita (${apt.orderNumber}) eliminada.`,
          `Appointment notification (${apt.orderNumber}) deleted.`
        ),
      });
      await loadInbox(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo eliminar la cita.',
                'Could not delete appointment.'
              ),
      });
    } finally {
      setBusyKey(null);
    }
  }

  const marketingEmailConfigured = Boolean(
    data?.marketingConfig?.marketingEmail?.trim()
  );

  const tabs: Array<{
    key: InboxTab;
    label: string;
    count: number;
    highlight?: boolean;
  }> = [
    {
      key: 'due',
      label: t('Avisar Hoy / Vencidos', 'Due Today / Overdue'),
      count: data?.dueAlerts.length ?? 0,
      highlight: (data?.dueAlerts.length ?? 0) > 0,
    },
    {
      key: 'appointments',
      label: t('Citas de Mantenimiento', 'Maintenance Appointments'),
      count: data?.appointments.length ?? 0,
      highlight: (data?.pendingAppointmentsCount ?? 0) > 0,
    },
    {
      key: 'upcoming',
      label: t('Próximos Programados', 'Upcoming Scheduled'),
      count: data?.upcomingAlerts.length ?? 0,
    },
    {
      key: 'completed',
      label: t('Completados', 'Completed'),
      count: data?.completedAlerts.length ?? 0,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Encabezado de Bandeja de Notificaciones */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
            <BellRing className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-black tracking-tight text-slate-950">
              {t(
                'Bandeja de Notificaciones · Mantenimiento General',
                'Notification Inbox · General Maintenance'
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'Avisos automáticos cuando llega la fecha asignada por el técnico y citas creadas por clientes.',
                'Automatic alerts when a technician-assigned maintenance date arrives, plus client-booked appointments.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {marketingEmailConfigured && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-snap-green-border bg-snap-green-soft px-3 py-1.5 text-xs font-bold text-snap-green-deep">
              <Mail className="h-3.5 w-3.5" />
              {data?.marketingConfig.marketingEmail}
              {data?.marketingConfig.hasSmtpPassword
                ? ` · ${t('SMTP Activo', 'SMTP Active')}`
                : ''}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadInbox(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-snap-green"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('Actualizar', 'Refresh')}
          </button>
        </div>
      </div>

      {/* Aviso si falta configurar el Correo de Publicidad */}
      {!loading && !marketingEmailConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            <div>
              <p className="font-extrabold text-amber-900">
                {t(
                  'Falta configurar el Correo de Publicidad de la compañía',
                  'Company Publicity Email not configured yet'
                )}
              </p>
              <p className="mt-0.5 text-amber-800">
                {t(
                  'Establece el correo oficial de publicidad en Admin Máster para enviar notificaciones de mantenimiento a tus clientes.',
                  'Set your company publicity email in Master Admin to dispatch maintenance alerts to your clients.'
                )}
              </p>
            </div>
          </div>
          {onConfigureMarketingEmail && (
            <button
              type="button"
              onClick={onConfigureMarketingEmail}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950"
            >
              <Settings className="h-3.5 w-3.5" />
              {t('Configurar Correo de Publicidad', 'Configure Publicity Email')}
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-bold ${
            feedback.type === 'success'
              ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
              : 'border border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Cuadros / Pestañas interactivas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-pressed={active}
              className={`rounded-2xl border p-4 text-left shadow-kickoff transition ${
                active
                  ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/25'
                  : 'border-slate-200 bg-white hover:border-snap-green/70'
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {item.label}
              </p>
              <p
                className={`mt-1 text-2xl font-black ${
                  item.highlight ? 'text-amber-800' : 'text-slate-950'
                }`}
              >
                {item.count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Contenido de cada pestaña */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          {t('Cargando notificaciones...', 'Loading notifications...')}
        </div>
      ) : tab === 'appointments' ? (
        <div className="space-y-3">
          {(data?.appointments ?? []).length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-xs text-slate-500">
              <CalendarCheck2 className="mx-auto mb-2 h-7 w-7 text-slate-400" />
              {t(
                'Ningún cliente ha agendado citas de mantenimiento todavía.',
                'No maintenance appointments have been booked by clients yet.'
              )}
            </div>
          ) : (
            (data?.appointments ?? []).map((apt) => {
              const isBusy = busyKey === `apt_${apt.id}`;
              const statusBadge =
                apt.status === 'CONFIRMED'
                  ? {
                      text: t('Confirmada', 'Confirmed'),
                      cls: 'bg-snap-green-soft text-snap-green-deep',
                    }
                  : apt.status === 'COMPLETED'
                    ? {
                        text: t('Completada', 'Completed'),
                        cls: 'bg-snap-green text-slate-950',
                      }
                    : apt.status === 'CANCELLED'
                      ? {
                          text: t('Cancelada', 'Cancelled'),
                          cls: 'bg-red-50 text-red-700',
                        }
                      : {
                          text: t('Pendiente de Confirmar', 'Pending Confirmation'),
                          cls: 'bg-amber-100 text-amber-900',
                        };

              return (
                <div
                  key={apt.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openOrder(apt.orderNumber)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openOrder(apt.orderNumber);
                    }
                  }}
                  className="flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-kickoff transition hover:border-snap-green hover:shadow-kickoff-hover md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-slate-950 px-3 py-0.5 font-mono text-xs font-bold text-snap-green">
                        {apt.orderNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${statusBadge.cls}`}
                      >
                        {statusBadge.text}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                        {apt.fulfillmentMethod === 'UPS_SHIPPING'
                          ? t('Envío UPS', 'UPS Shipping')
                          : apt.fulfillmentMethod === 'LOCAL_PICKUP'
                            ? t('Retiro Local', 'Local Pickup')
                            : t('Visita en Taller', 'Workshop Visit')}
                      </span>
                    </div>
                    <p className="text-base font-extrabold text-slate-950">
                      {apt.deviceSummary} ·{' '}
                      <span className="text-snap-green-dark">
                        {formatMaintenanceDate(apt.preferredDate, locale)} ({apt.preferredTimeSlot})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {t('Cliente:', 'Client:')} {apt.customerName} ({apt.customerEmail}
                      {apt.customerPhone ? ` · ${apt.customerPhone}` : ''})
                    </p>
                    {apt.notes && (
                      <p className="text-xs text-slate-600">
                        <span className="font-bold">{t('Nota:', 'Note:')}</span> {apt.notes}
                      </p>
                    )}
                  </div>

                  <div
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="flex flex-wrap items-center gap-2"
                  >
                    {apt.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAppointmentStatus(apt, 'CONFIRMED')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t('Confirmar Cita', 'Confirm')}
                      </button>
                    )}
                    {(apt.status === 'PENDING' || apt.status === 'CONFIRMED') && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAppointmentStatus(apt, 'COMPLETED')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t('Completar', 'Complete')}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAppointmentStatus(apt, 'CANCELLED')}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t('Cancelar', 'Cancel')}
                        </button>
                      </>
                    )}
                    {confirmDeleteKey === `apt_${apt.id}` ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-2.5 py-1">
                        <span className="text-[11px] font-extrabold text-red-700">
                          {t('¿Eliminar?', 'Delete?')}
                        </span>
                        <button
                          type="button"
                          disabled={busyKey === `del_apt_${apt.id}`}
                          onClick={() => void handleDeleteAppointment(apt)}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {t('Confirmar', 'Confirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                        >
                          {t('Cancelar', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || busyKey === `del_apt_${apt.id}`}
                        onClick={() => setConfirmDeleteKey(`apt_${apt.id}`)}
                        title={t('Eliminar notificación', 'Delete notification')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('Eliminar', 'Delete')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        (() => {
          const list =
            tab === 'due'
              ? data?.dueAlerts ?? []
              : tab === 'upcoming'
                ? data?.upcomingAlerts ?? []
                : data?.completedAlerts ?? [];

          if (list.length === 0) {
            return (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-xs text-slate-500">
                <BellRing className="mx-auto mb-2 h-7 w-7 text-slate-400" />
                {tab === 'due'
                  ? t(
                      'No hay alertas de mantenimiento pendientes para avisar hoy.',
                      'No maintenance alerts are due for notification right now.'
                    )
                  : tab === 'upcoming'
                    ? t(
                        'No hay mantenimientos programados para fechas futuras.',
                        'No upcoming scheduled maintenance alerts.'
                      )
                    : t(
                        'Aún no hay mantenimientos marcados como completados.',
                        'No completed maintenance cycles yet.'
                      )}
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {list.map((order) => {
                const m = computeMaintenanceState(order);
                const alert = order.maintenanceAlert!;
                const sending = busyKey === `send_${order.orderNumber}`;
                const completing = busyKey === `done_${order.orderNumber}`;
                const mailto = mailtoLinks[order.orderNumber];

                return (
                  <div
                    key={order.orderNumber}
                    role="button"
                    tabIndex={0}
                    onClick={() => openOrder(order.orderNumber)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openOrder(order.orderNumber);
                      }
                    }}
                    className={`cursor-pointer rounded-2xl border p-5 shadow-kickoff transition hover:border-snap-green hover:shadow-kickoff-hover ${
                      m.isDue && !alert.completedAt
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-950 px-3 py-0.5 font-mono text-xs font-bold text-snap-green">
                            {order.orderNumber}
                          </span>
                          {m.state === 'COMPLETED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                              <CheckCircle2 className="h-3 w-3" />
                              {t('Completado', 'Completed')}
                            </span>
                          ) : m.state === 'APPOINTMENT_BOOKED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[11px] font-extrabold text-snap-green-deep">
                              <CalendarCheck2 className="h-3 w-3" />
                              {t('Cliente agendó cita', 'Client booked appointment')}
                            </span>
                          ) : m.isDue ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                              <BellRing className="h-3 w-3" />
                              {m.daysUntilDue === 0
                                ? t('¡Hoy toca mantenimiento! Avisar al usuario', 'Maintenance due today! Notify user')
                                : t(
                                    `Hace ${Math.abs(m.daysUntilDue)} días · Avisar al usuario`,
                                    `${Math.abs(m.daysUntilDue)} days overdue · Notify user`
                                  )}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[11px] font-extrabold text-snap-green-dark">
                              <Clock className="h-3 w-3" />
                              {t(
                                `En ${m.daysUntilDue} días`,
                                `In ${m.daysUntilDue} days`
                              )}
                            </span>
                          )}

                          {alert.emailSentAt && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-snap-green-dark ring-1 ring-snap-green-border">
                              <Mail className="h-3 w-3" />
                              {t('Correo enviado:', 'Emailed:')}{' '}
                              {formatMaintenanceDate(alert.emailSentAt, locale)}
                            </span>
                          )}
                        </div>

                        <p className="text-base font-extrabold text-slate-950">
                          {order.device.brand} {order.device.model}
                        </p>
                        <p className="text-xs text-slate-600">
                          <span className="font-bold">{t('Cliente:', 'Client:')}</span>{' '}
                          {order.customerName} ({order.customerEmail}
                          {order.customerPhone ? ` · ${order.customerPhone}` : ''})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t('Fecha alerta:', 'Alert date:')}{' '}
                          <span className="font-bold text-slate-800">
                            {formatMaintenanceDate(alert.scheduledFor, locale)}
                          </span>
                          {alert.setByName
                            ? ` · ${t('Programado por:', 'Scheduled by:')} ${alert.setByName}`
                            : ''}
                        </p>
                        {alert.notes && (
                          <p className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                            <span className="font-bold text-slate-900">
                              {t('Nota técnica:', 'Technical note:')}
                            </span>{' '}
                            {alert.notes}
                          </p>
                        )}
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="flex flex-wrap items-center gap-2"
                      >
                        {m.state !== 'COMPLETED' && (
                          <>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => void handleSendEmail(order)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {sending
                                ? t('Enviando...', 'Sending...')
                                : alert.emailSentAt
                                  ? t('Reenviar Correo', 'Resend Email')
                                  : t('Avisar por Correo', 'Send Email Notice')}
                            </button>
                            {mailto && (
                              <a
                                href={mailto}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:border-slate-950"
                              >
                                <Mail className="h-3.5 w-3.5" />
                                {t('Abrir Correo', 'Open Mail')}
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={completing}
                              onClick={() => void handleCompleteAlert(order)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-snap-green disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-snap-green-dark" />
                              {t('Marcar Atendido', 'Mark Done')}
                            </button>
                          </>
                        )}
                        {confirmDeleteKey === `alert_${order.orderNumber}` ? (
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-2.5 py-1">
                            <span className="text-[11px] font-extrabold text-red-700">
                              {t('¿Eliminar?', 'Delete?')}
                            </span>
                            <button
                              type="button"
                              disabled={busyKey === `del_alert_${order.orderNumber}`}
                              onClick={() => void handleDeleteAlert(order)}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {t('Confirmar', 'Confirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                            >
                              {t('Cancelar', 'Cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              sending ||
                              completing ||
                              busyKey === `del_alert_${order.orderNumber}`
                            }
                            onClick={() =>
                              setConfirmDeleteKey(`alert_${order.orderNumber}`)
                            }
                            title={t('Eliminar notificación', 'Delete notification')}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t('Eliminar', 'Delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()
      )}
    </div>
  );
}

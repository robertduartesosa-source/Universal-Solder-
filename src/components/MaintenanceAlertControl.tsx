'use client';

import React, { useEffect, useState } from 'react';
import {
  BellRing,
  BellOff,
  Calendar,
  CheckCircle2,
  Clock,
  MailCheck,
  Save,
  CalendarCheck2,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import { apiFetch } from '@/lib/api-client';
import {
  DEFAULT_MAINTENANCE_INTERVAL_DAYS,
  addDaysToDateInput,
  computeMaintenanceState,
  diffDaysFromToday,
  extractDateOnly,
  formatMaintenanceDate,
  formatMaintenanceInterval,
} from '@/lib/maintenance';
import type { RepairOrder } from '@/types/snapfix';

interface MaintenanceAlertControlProps {
  order: RepairOrder;
  disabled?: boolean;
  onOrderUpdated: (updated: RepairOrder) => void;
}

const PRESET_DAYS = [
  { days: 0, labelEs: 'Hoy', labelEn: 'Today' },
  { days: 30, labelEs: '30 días', labelEn: '30 days' },
  { days: 60, labelEs: '60 días', labelEn: '60 days' },
  { days: 90, labelEs: '90 días', labelEn: '90 days' },
  { days: 180, labelEs: '6 meses', labelEn: '6 months' },
  { days: 365, labelEs: '1 año', labelEn: '1 year' },
];

export default function MaintenanceAlertControl({
  order,
  disabled = false,
  onOrderUpdated,
}: MaintenanceAlertControlProps) {
  const { locale, t } = useLanguage();
  const state = computeMaintenanceState(order);

  const [enabled, setEnabled] = useState<boolean>(state.enabled);
  const [daysInput, setDaysInput] = useState<string>(
    String(order.maintenanceAlert?.intervalDays ?? DEFAULT_MAINTENANCE_INTERVAL_DAYS)
  );
  const [dateInput, setDateInput] = useState<string>(
    extractDateOnly(order.maintenanceAlert?.scheduledFor) ||
      addDaysToDateInput(DEFAULT_MAINTENANCE_INTERVAL_DAYS)
  );
  const [notesInput, setNotesInput] = useState<string>(
    order.maintenanceAlert?.notes || ''
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const nextState = computeMaintenanceState(order);
    const defaultDays =
      order.maintenanceAlert?.intervalDays ?? DEFAULT_MAINTENANCE_INTERVAL_DAYS;
    setEnabled(nextState.enabled);
    setDaysInput(String(defaultDays));
    setDateInput(
      extractDateOnly(order.maintenanceAlert?.scheduledFor) ||
        addDaysToDateInput(defaultDays)
    );
    setNotesInput(order.maintenanceAlert?.notes || '');
    setFeedback(null);
  }, [order]);

  function handleDaysChange(raw: string) {
    setDaysInput(raw);
    const num = Number(raw);
    if (!Number.isNaN(num) && num >= 0 && num <= 1095) {
      setDateInput(addDaysToDateInput(num));
    }
  }

  function handleDateChange(nextDate: string) {
    setDateInput(nextDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      const diff = Math.max(0, diffDaysFromToday(nextDate));
      setDaysInput(String(diff));
    }
  }

  async function saveAlert(options: {
    nextEnabled: boolean;
    markCompleted?: boolean;
  }) {
    setSaving(true);
    setFeedback(null);
    try {
      const parsedDays = Math.max(0, Math.min(1095, Number(daysInput) || 0));
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/maintenance`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            enabled: options.nextEnabled,
            intervalDays: parsedDays,
            scheduledFor: dateInput || addDaysToDateInput(parsedDays),
            notes: notesInput.trim() || undefined,
            markCompleted: options.markCompleted,
          }),
        }
      );
      onOrderUpdated(res.order);
      setEnabled(Boolean(res.order.maintenanceAlert?.enabled));
      setFeedback({
        type: 'success',
        text: !options.nextEnabled
          ? t(
              'Aviso de mantenimiento desactivado. No se notificará al cliente.',
              'Maintenance alert disabled. The client will not be notified.'
            )
          : options.markCompleted
            ? t(
                'Mantenimiento general marcado como completado.',
                'General maintenance marked as completed.'
              )
            : t(
                `Aviso de mantenimiento general programado para el ${formatMaintenanceDate(res.order.maintenanceAlert?.scheduledFor, locale)}.`,
                `General maintenance alert scheduled for ${formatMaintenanceDate(res.order.maintenanceAlert?.scheduledFor, locale)}.`
              ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo guardar el aviso de mantenimiento.',
                'Could not save maintenance alert.'
              ),
      });
    } finally {
      setSaving(false);
    }
  }

  const statusBadge =
    state.state === 'COMPLETED'
      ? {
          label: t('Completado', 'Completed'),
          cls: 'bg-snap-green text-slate-950',
          Icon: CheckCircle2,
        }
      : state.state === 'APPOINTMENT_BOOKED'
        ? {
            label: t('Cita Agendada', 'Appointment Booked'),
            cls: 'bg-snap-green-soft text-snap-green-deep',
            Icon: CalendarCheck2,
          }
        : state.state === 'NOTIFIED'
          ? {
              label: t('Cliente Avisado', 'Client Notified'),
              cls: 'bg-snap-green-soft text-snap-green-deep',
              Icon: MailCheck,
            }
          : state.state === 'DUE'
            ? {
                label:
                  state.daysUntilDue === 0
                    ? t('Vence Hoy · En Bandeja', 'Due Today · In Inbox')
                    : t(
                        `Vencido (${Math.abs(state.daysUntilDue)} d)`,
                        `Overdue (${Math.abs(state.daysUntilDue)}d)`
                      ),
                cls: 'bg-amber-100 text-amber-900',
                Icon: BellRing,
              }
            : state.state === 'SCHEDULED'
              ? {
                  label: t(
                    `Programado · ${state.daysUntilDue} d`,
                    `Scheduled · ${state.daysUntilDue}d`
                  ),
                  cls: 'bg-white text-snap-green-dark ring-1 ring-snap-green-border',
                  Icon: Clock,
                }
              : {
                  label: t('Desactivado', 'Off'),
                  cls: 'bg-slate-100 text-slate-600',
                  Icon: BellOff,
                };

  const StatusIcon = statusBadge.Icon;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              enabled
                ? 'bg-slate-950 text-snap-green'
                : 'bg-slate-200 text-slate-500'
            }`}
          >
            {enabled ? (
              <BellRing className="h-4 w-4" />
            ) : (
              <BellOff className="h-4 w-4" />
            )}
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t('Aviso de Mantenimiento General', 'General Maintenance Alert')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t(
                'Opcional por orden. Solo se exigirá mantenimiento y se avisará al cliente si el técnico activa esta alerta.',
                'Optional per order. Maintenance is only required and notified to the client if a technician enables this alert.'
              )}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${statusBadge.cls}`}
        >
          <StatusIcon className="h-3.5 w-3.5" />
          {statusBadge.label}
        </span>
      </div>

      {/* Interruptor de activación */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-900">
          <input
            type="checkbox"
            disabled={disabled || saving}
            checked={enabled}
            onChange={(e) => {
              const checked = e.target.checked;
              setEnabled(checked);
              if (!checked && order.maintenanceAlert?.enabled) {
                void saveAlert({ nextEnabled: false });
              }
            }}
            className="h-4 w-4 rounded border-slate-300 accent-snap-green"
          />
          {t(
            'Activar aviso de mantenimiento general para esta orden',
            'Enable general maintenance alert for this order'
          )}
        </label>

        {order.maintenanceAlert?.setByName && order.maintenanceAlert.enabled && (
          <span className="text-[11px] font-semibold text-slate-500">
            {t('Asignado por:', 'Set by:')} {order.maintenanceAlert.setByName}
          </span>
        )}
      </div>

      {(state.recurringEnabled || order.orderKind === 'RECURRING_MAINTENANCE') && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-[11px] font-bold text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className="h-3.5 w-3.5 shrink-0" />
            {state.recurringEnabled
              ? t(
                  `Mantenimiento recurrente activado por el cliente · Ciclo original: ${formatMaintenanceInterval(state.originalIntervalDays, locale)}`,
                  `Recurring maintenance enabled by client · Original interval: ${formatMaintenanceInterval(state.originalIntervalDays, locale)}`
                )
              : t(
                  `Orden recurrente de mantenimiento · Nueva asignación basada en el ciclo inicial (${formatMaintenanceInterval(state.originalIntervalDays, locale)})`,
                  `Recurring maintenance order · New schedule based on initial interval (${formatMaintenanceInterval(state.originalIntervalDays, locale)})`
                )}
          </span>
        </div>
      )}

      {enabled && (
        <div className="space-y-3 pt-1">
          {/* Presets rápidos de tiempo personalizado */}
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_DAYS.map((preset) => {
              const active = Number(daysInput) === preset.days;
              return (
                <button
                  key={preset.days}
                  type="button"
                  disabled={disabled || saving}
                  onClick={() => handleDaysChange(String(preset.days))}
                  className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition disabled:opacity-50 ${
                    active
                      ? 'bg-snap-green text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-snap-green'
                  }`}
                >
                  {locale === 'en' ? preset.labelEn : preset.labelEs}
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {t('Tiempo personalizado (días)', 'Custom interval (days)')}
              </label>
              <input
                type="number"
                min={0}
                max={1095}
                disabled={disabled || saving}
                value={daysInput}
                onChange={(e) => handleDaysChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {t('Fecha exacta de la alerta', 'Exact alert date')}
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="date"
                  disabled={disabled || saving}
                  value={dateInput}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-bold text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {t(
                  'Recomendación técnica del mantenimiento (opcional)',
                  'Technical maintenance recommendation (optional)'
                )}
              </label>
              <input
                type="text"
                disabled={disabled || saving}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder={t(
                  'Ej. Limpieza interna, cambio de pasta térmica y revisión de ventiladores...',
                  'e.g. Internal dust cleaning, thermal paste replacement, and fan check...'
                )}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-slate-500">
              {order.maintenanceAlert?.emailSentAt ? (
                <span className="inline-flex items-center gap-1 font-semibold text-snap-green-dark">
                  <MailCheck className="h-3.5 w-3.5" />
                  {t('Correo enviado:', 'Email sent:')}{' '}
                  {formatMaintenanceDate(order.maintenanceAlert.emailSentAt, locale)}
                </span>
              ) : (
                <span>
                  {t(
                    'Al llegar esta fecha aparecerá en la Bandeja de Notificaciones del Admin Máster.',
                    'When this date arrives, it will appear in the Master Admin Notification Inbox.'
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {order.maintenanceAlert?.enabled && !order.maintenanceAlert.completedAt && (
                <button
                  type="button"
                  disabled={disabled || saving}
                  onClick={() =>
                    void saveAlert({ nextEnabled: true, markCompleted: true })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-snap-green disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-snap-green-dark" />
                  {t('Marcar Completado', 'Mark Completed')}
                </button>
              )}
              <button
                type="button"
                disabled={disabled || saving}
                onClick={() => void saveAlert({ nextEnabled: true })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving
                  ? t('Guardando...', 'Saving...')
                  : t('Guardar Aviso', 'Save Alert')}
              </button>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-bold ${
            feedback.type === 'success'
              ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
              : 'border border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}

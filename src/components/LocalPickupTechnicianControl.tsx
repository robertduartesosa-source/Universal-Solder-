'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DollarSign,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useLanguage } from './LanguageProvider';
import LocalPickupVoucher from './LocalPickupVoucher';
import type { LocalPickupAddress, RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface LocalPickupTechnicianControlProps {
  order: RepairOrder;
  workshopAddress?: WorkshopAddress;
  disabled?: boolean;
  onOrderUpdated: (updated: RepairOrder, message?: string) => void;
}

function formatAddr(addr: LocalPickupAddress): string {
  return `${addr.streetAddress}, ${addr.city}, ${addr.state} ${addr.zipCode}`;
}

export default function LocalPickupTechnicianControl({
  order,
  workshopAddress,
  disabled = false,
  onOrderUpdated,
}: LocalPickupTechnicianControlProps) {
  const { t } = useLanguage();
  const localPickup = order.localPickup;

  const [feeInput, setFeeInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [markingPickedUp, setMarkingPickedUp] = useState(false);
  const [showVoucher, setShowVoucher] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setFeeInput(
      localPickup?.feeUsd !== undefined ? String(localPickup.feeUsd) : ''
    );
    setNotesInput(localPickup?.technicianNotes || '');
  }, [order.orderNumber, localPickup?.feeUsd, localPickup?.technicianNotes, localPickup?.status]);

  useEffect(() => {
    setFeedback(null);
    setShowVoucher(false);
  }, [order.orderNumber]);

  if (order.fulfillmentMethod !== 'LOCAL_PICKUP' || !localPickup) {
    return null;
  }

  const awaitingTech = localPickup.status === 'AWAITING_TECH_QUOTE';
  const mutuallyAccepted = localPickup.status === 'MUTUALLY_ACCEPTED';

  async function handleSubmitFee(e: React.FormEvent) {
    e.preventDefault();
    if (disabled) return;
    setFeedback(null);

    const parsedFee = Number(feeInput);
    if (!Number.isFinite(parsedFee) || parsedFee < 0) {
      setFeedback({
        type: 'error',
        text: t(
          'Ingresa un precio válido en USD (0 o mayor).',
          'Enter a valid price in USD (0 or higher).'
        ),
      });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/local-pickup`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: 'TECHNICIAN_QUOTE_ACCEPT',
            feeUsd: parsedFee,
            technicianNotes: notesInput.trim() || undefined,
          }),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo guardar la tarifa de recogida y entrega.',
                'Could not save the pickup and delivery fee.'
              ),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDevicePickedUp() {
    if (disabled || markingPickedUp) return;
    setFeedback(null);
    setMarkingPickedUp(true);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/local-pickup`,
        {
          method: 'POST',
          body: JSON.stringify({ action: 'TECHNICIAN_DEVICE_PICKED_UP' }),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo confirmar la recolección del dispositivo.',
                'Could not confirm device pickup.'
              ),
      });
    } finally {
      setMarkingPickedUp(false);
    }
  }

  const statusPill =
    localPickup.status === 'AWAITING_TECH_QUOTE'
      ? {
          text: t('Tarifa del Técnico Pendiente', 'Technician Fee Needed'),
          className: 'border-amber-300 bg-amber-100 text-amber-900',
        }
      : localPickup.status === 'AWAITING_CLIENT_ACCEPTANCE'
        ? {
            text: t('Técnico Aceptó · Esperando Cliente', 'Tech Accepted · Awaiting Client'),
            className: 'border-snap-green-border bg-snap-green-soft text-snap-green-deep',
          }
        : localPickup.status === 'MUTUALLY_ACCEPTED'
          ? {
              text: t('Acuerdo Mutuo Confirmado', 'Mutually Accepted'),
              className: 'border-snap-green bg-snap-green text-slate-950',
            }
          : {
              text: t('Cliente Rechazó Tarifa', 'Client Declined Fee'),
              className: 'border-red-200 bg-red-50 text-red-700',
            };

  return (
    <div
      className={`space-y-4 rounded-2xl border bg-slate-50 p-4 ${
        awaitingTech ? 'border-amber-300' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <Navigation className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t('Retiro y Entrega Local · Direcciones y Tarifa', 'Local Pickup & Delivery · Addresses & Fee')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t(
                'Establece y acepta el precio de recogida y entrega. Ambos deben aceptar para avanzar.',
                'Set and accept the pickup and delivery price. Both parties must accept to continue.'
              )}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${statusPill.className}`}
        >
          {statusPill.text}
        </span>
      </div>

      {/* Ambas direcciones elegidas por el cliente */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <p className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
            <MapPin className="h-3 w-3" />
            {t('1. Recogida del Dispositivo', '1. Device Pickup')}
          </p>
          <p className="mt-1 font-bold text-slate-950">
            {formatAddr(localPickup.pickupAddress)}
          </p>
          {localPickup.pickupAddress.referenceNotes && (
            <p className="mt-1 text-[11px] text-slate-500">
              {localPickup.pickupAddress.referenceNotes}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <p className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
            <MapPin className="h-3 w-3" />
            {t('2. Entrega del Dispositivo', '2. Device Delivery')}
          </p>
          <p className="mt-1 font-bold text-slate-950">
            {formatAddr(localPickup.deliveryAddress)}
          </p>
          {localPickup.deliveryAddress.referenceNotes && (
            <p className="mt-1 text-[11px] text-slate-500">
              {localPickup.deliveryAddress.referenceNotes}
            </p>
          )}
        </div>
      </div>

      {/* Estado de aceptación mutua */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span
          key={localPickup.technicianAccepted ? 'tech-accepted' : 'tech-pending'}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
            localPickup.technicianAccepted
              ? 'bg-snap-green-soft text-snap-green-deep'
              : 'bg-amber-100 text-amber-900'
          }`}
        >
          <span className="inline-flex shrink-0" aria-hidden="true">
            {localPickup.technicianAccepted ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
          </span>
          <span>
            {localPickup.technicianAccepted
              ? t('Técnico aceptó', 'Technician accepted')
              : t('Técnico pendiente', 'Technician pending')}
          </span>
        </span>
        <span
          key={localPickup.clientAccepted ? 'client-accepted' : 'client-pending'}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
            localPickup.clientAccepted
              ? 'bg-snap-green-soft text-snap-green-deep'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          <span className="inline-flex shrink-0" aria-hidden="true">
            {localPickup.clientAccepted ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
          </span>
          <span>
            {localPickup.clientAccepted
              ? t('Cliente aceptó', 'Client accepted')
              : t('Cliente pendiente', 'Client pending')}
          </span>
        </span>
        {localPickup.feeUsd !== undefined && (
          <span className="ml-auto font-mono text-xs font-black text-slate-950">
            <span>{t('Tarifa:', 'Fee:')}</span>{' '}
            <span>${localPickup.feeUsd} USD</span>
          </span>
        )}
      </div>

      {!mutuallyAccepted && (
        <form onSubmit={handleSubmitFee} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {t('Precio Recogida y Entrega (USD) *', 'Pickup & Delivery Price (USD) *')}
            </label>
            <div className="relative">
              <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-snap-green-dark" />
              <input
                type="number"
                required
                min={0}
                step="0.01"
                disabled={disabled}
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                placeholder="20.00"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 font-mono text-xs font-black text-slate-950 outline-none focus:border-snap-green disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {t('Nota de ruta u horario (opcional)', 'Route or schedule note (optional)')}
            </label>
            <input
              type="text"
              disabled={disabled}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder={t(
                'Ej. Recogida mañana entre 2:00 PM y 4:00 PM',
                'e.g. Pickup tomorrow between 2:00 PM and 4:00 PM'
              )}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
            />
          </div>

          {feedback && (
            <div
              className={`sm:col-span-2 rounded-xl px-3 py-2 text-xs font-bold ${
                feedback.type === 'success'
                  ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={disabled || saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-snap-green py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                {saving
                  ? t('Guardando tarifa...', 'Saving fee...')
                  : t(
                      'Establecer Precio y Aceptar Recogida/Entrega',
                      'Set Price & Accept Pickup/Delivery'
                    )}
              </span>
            </button>
          </div>
        </form>
      )}

      {mutuallyAccepted && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-snap-green-border bg-white p-3">
          <div className="text-xs">
            <p className="font-extrabold text-slate-950">
              {localPickup.devicePickedUp
                ? t(
                    '2.2 De regreso al taller · Dispositivo recogido',
                    '2.2 Returning to workshop · Device picked up'
                  )
                : t(
                    '2.1 Ida a recoger · En camino al domicilio',
                    '2.1 Heading to pick up · En route to address'
                  )}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {localPickup.devicePickedUp
                ? t(
                    'La animación del cliente ya muestra el vehículo de regreso al taller. Al llegar al taller pasa la orden a Cola de Reparación.',
                    'The client animation now shows the vehicle returning to the workshop. Once back at the workshop, move the order to Repair Queue.'
                  )
                : t(
                    'Al recibir el equipo del cliente, pulsa el botón para cambiar la animación a "De regreso al taller".',
                    'Once you collect the device from the client, press the button to switch the animation to "Returning to workshop".'
                  )}
            </p>
          </div>
          {localPickup.devicePickedUp ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-snap-green px-3 py-1.5 text-[11px] font-black text-slate-950">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t('Recogido · Regresando', 'Picked Up · Returning')}</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={disabled || markingPickedUp}
              onClick={() => void handleConfirmDevicePickedUp()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
            >
              <Navigation className="h-3.5 w-3.5 shrink-0" />
              <span>
                {markingPickedUp
                  ? t('Confirmando...', 'Confirming...')
                  : t(
                      'Confirmar Recogido · Regresar al Taller',
                      'Confirm Picked Up · Return to Lab'
                    )}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Botón para ver / imprimir el Comprobante de Recolección con firmas */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <p className="text-[11px] font-semibold text-slate-600">
          {t(
            'Comprobante imprimible con datos de quien entrega, quien recoge y espacios para firma.',
            'Printable handover voucher with client/technician details and signature lines.'
          )}
        </p>
        <button
          type="button"
          onClick={() => setShowVoucher((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-900 transition hover:border-snap-green hover:bg-snap-green-soft"
        >
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
          <span>
            {showVoucher
              ? t('Ocultar Comprobante', 'Hide Voucher')
              : t('Comprobante de Recolección', 'Pickup Voucher')}
          </span>
        </button>
      </div>

      {showVoucher && (
        <div className="pt-2">
          <LocalPickupVoucher order={order} workshopAddress={workshopAddress} />
        </div>
      )}
    </div>
  );
}

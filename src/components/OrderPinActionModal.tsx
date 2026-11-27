'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  Pencil,
  Trash2,
  Archive,
  ShieldAlert,
  Eye,
  EyeOff,
  Save,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import { apiFetch } from '@/lib/api-client';
import { DEVICE_CATEGORIES } from '@/lib/stages';
import type {
  DeviceCategory,
  FulfillmentMethod,
  RepairOrder,
} from '@/types/snapfix';

interface OrderPinActionModalProps {
  order: RepairOrder | null;
  mode: 'edit' | 'delete' | 'archive' | null;
  onClose: () => void;
  onOrderUpdated?: (updated: RepairOrder) => void;
  onOrderDeleted?: (orderNumber: string) => void;
  onOrderArchived?: (archivedOrder: RepairOrder) => void;
}

/**
 * Modal de seguridad para Modificar, Archivar o Eliminar una orden.
 * Requiere obligatoriamente el PIN único de 6 dígitos del Admin Máster.
 */
export default function OrderPinActionModal({
  order,
  mode,
  onClose,
  onOrderUpdated,
  onOrderDeleted,
  onOrderArchived,
}: OrderPinActionModalProps) {
  const { locale, t } = useLanguage();

  const [masterPin, setMasterPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Campos editables de la orden
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] =
    useState<FulfillmentMethod>('UPS_SHIPPING');
  const [deviceCategory, setDeviceCategory] = useState<DeviceCategory>('CONSOLE');
  const [deviceBrand, setDeviceBrand] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [suspectedFault, setSuspectedFault] = useState('');
  const [minPriceUsd, setMinPriceUsd] = useState('');
  const [maxPriceUsd, setMaxPriceUsd] = useState('');
  const [finalPriceUsd, setFinalPriceUsd] = useState('');
  const [estimatedDays, setEstimatedDays] = useState('');
  const [technicianNotes, setTechnicianNotes] = useState('');

  useEffect(() => {
    if (!order || !mode) return;
    setMasterPin('');
    setShowPin(false);
    setError(null);
    setCustomerName(order.customerName);
    setCustomerEmail(order.customerEmail);
    setCustomerPhone(order.customerPhone || '');
    setFulfillmentMethod(order.fulfillmentMethod);
    setDeviceCategory(order.device.category);
    setDeviceBrand(order.device.brand);
    setDeviceModel(order.device.model);
    setSerialNumber(order.device.serialNumber || '');
    setIssueDescription(order.device.issueDescription);
    setSuspectedFault(order.diagnostic.suspectedFault);
    setMinPriceUsd(String(order.quote.minPriceUsd));
    setMaxPriceUsd(String(order.quote.maxPriceUsd));
    setFinalPriceUsd(
      order.quote.finalPriceUsd ? String(order.quote.finalPriceUsd) : ''
    );
    setEstimatedDays(order.quote.estimatedDays || '');
    setTechnicianNotes(order.diagnostic.technicianNotes || '');
  }, [order, mode]);

  if (!order || !mode) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;

    const cleanedPin = masterPin.replace(/\D/g, '');
    if (cleanedPin.length !== 6) {
      setError(
        t(
          'Ingresa el PIN único de 6 dígitos del Admin Máster.',
          'Enter the unique 6-digit Master Admin PIN.'
        )
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'delete') {
        await apiFetch<{ deleted: boolean }>(
          `/api/orders/${encodeURIComponent(order.orderNumber)}/manage`,
          {
            method: 'DELETE',
            body: JSON.stringify({ masterPin: cleanedPin }),
          }
        );
        onOrderDeleted?.(order.orderNumber);
        onClose();
        return;
      }

      if (mode === 'archive') {
        const res = await apiFetch<{ order: RepairOrder }>(
          `/api/orders/${encodeURIComponent(order.orderNumber)}/archive`,
          {
            method: 'PATCH',
            body: JSON.stringify({ archived: true, masterPin: cleanedPin }),
          }
        );
        onOrderArchived?.(res.order);
        onClose();
        return;
      }

      const parsedMin = Number(minPriceUsd);
      const parsedMax = Number(maxPriceUsd);
      const parsedFinal = finalPriceUsd.trim() ? Number(finalPriceUsd.trim()) : null;

      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/manage`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            masterPin: cleanedPin,
            customerName: customerName.trim(),
            customerEmail: customerEmail.trim(),
            customerPhone: customerPhone.trim(),
            fulfillmentMethod,
            deviceCategory,
            deviceBrand: deviceBrand.trim(),
            deviceModel: deviceModel.trim(),
            serialNumber: serialNumber.trim(),
            issueDescription: issueDescription.trim(),
            suspectedFault: suspectedFault.trim(),
            minPriceUsd: !Number.isNaN(parsedMin) && parsedMin > 0 ? parsedMin : undefined,
            maxPriceUsd: !Number.isNaN(parsedMax) && parsedMax > 0 ? parsedMax : undefined,
            finalPriceUsd:
              parsedFinal === null
                ? null
                : !Number.isNaN(parsedFinal) && parsedFinal > 0
                  ? parsedFinal
                  : undefined,
            estimatedDays: estimatedDays.trim() || undefined,
            technicianNotes: technicianNotes.trim(),
          }),
        }
      );
      onOrderUpdated?.(res.order);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'delete'
            ? t('No se pudo eliminar la orden.', 'Could not delete order.')
            : mode === 'archive'
              ? t('No se pudo archivar la orden.', 'Could not archive order.')
              : t('No se pudo modificar la orden.', 'Could not update order.')
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`relative max-h-[90vh] w-full overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl ${
          mode === 'edit' ? 'max-w-2xl' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Cerrar ventana', 'Close modal')}
          className="absolute right-4 top-4 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-start gap-3 pr-8">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              mode === 'delete'
                ? 'bg-red-50 text-red-700'
                : 'bg-slate-950 text-snap-green'
            }`}
          >
            {mode === 'delete' ? (
              <Trash2 className="h-5 w-5" />
            ) : mode === 'archive' ? (
              <Archive className="h-5 w-5" />
            ) : (
              <Pencil className="h-5 w-5" />
            )}
          </span>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-black text-slate-800">
              {order.orderNumber}
            </span>
            <h3 className="mt-1 text-xl font-black tracking-tight text-slate-950">
              {mode === 'delete'
                ? t('Eliminar Orden Permanentemente', 'Permanently Delete Order')
                : mode === 'archive'
                  ? t('Archivar Orden', 'Archive Order')
                  : t('Modificar Datos de la Orden', 'Modify Order Details')}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {mode === 'delete'
                ? t(
                    'Esta acción eliminará la orden de forma definitiva. Se requiere el PIN único del Admin Máster.',
                    'This action permanently deletes the order. The unique Master Admin PIN is required.'
                  )
                : mode === 'archive'
                  ? t(
                      'La orden desaparecerá de las bandejas activas del taller y admin, quedará guardada en Archivadas del Admin Máster y seguirá siempre visible para el cliente. Se requiere el PIN único del Admin Máster.',
                      'The order will disappear from active workshop and admin queues, remain stored in Master Admin Archived orders, and stay visible to the client. The unique Master Admin PIN is required.'
                    )
                  : t(
                      'Actualiza los datos del cliente, equipo o cotización. Se requiere el PIN único del Admin Máster para guardar.',
                      'Update client, device, or quote details. The unique Master Admin PIN is required to save.'
                    )}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'delete' ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              <p className="flex items-center gap-1.5 font-extrabold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {t('Resumen de la orden a eliminar:', 'Order summary to delete:')}
              </p>
              <p className="mt-1.5 font-bold text-slate-950">
                {order.device.brand} {order.device.model}
              </p>
              <p className="text-slate-600">
                {t('Cliente:', 'Client:')} {order.customerName} ({order.customerEmail})
              </p>
            </div>
          ) : mode === 'archive' ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-extrabold text-slate-900">
                <Archive className="h-4 w-4 shrink-0 text-snap-green-dark" />
                {t('Resumen de la orden a archivar:', 'Order summary to archive:')}
              </p>
              <p className="mt-1.5 font-bold text-slate-950">
                {order.device.brand} {order.device.model}
              </p>
              <p className="text-slate-600">
                {t('Cliente:', 'Client:')} {order.customerName} ({order.customerEmail})
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Datos del cliente */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Nombre del cliente *', 'Client name *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Correo del cliente *', 'Client email *')}
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Teléfono', 'Phone')}
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
              </div>

              {/* Equipo */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Categoría', 'Category')}
                  </label>
                  <select
                    value={deviceCategory}
                    onChange={(e) =>
                      setDeviceCategory(e.target.value as DeviceCategory)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  >
                    {DEVICE_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {locale === 'en' ? c.labelEn : c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Marca *', 'Brand *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceBrand}
                    onChange={(e) => setDeviceBrand(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Modelo *', 'Model *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceModel}
                    onChange={(e) => setDeviceModel(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Número de serie', 'Serial Number')}
                  </label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
              </div>

              {/* Cotización y modalidad */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Mín. USD', 'Min USD')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={minPriceUsd}
                    onChange={(e) => setMinPriceUsd(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Máx. USD', 'Max USD')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxPriceUsd}
                    onChange={(e) => setMaxPriceUsd(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Precio Final USD', 'Final Price USD')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={finalPriceUsd}
                    onChange={(e) => setFinalPriceUsd(e.target.value)}
                    placeholder="—"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Modalidad', 'Fulfillment')}
                  </label>
                  <select
                    value={fulfillmentMethod}
                    onChange={(e) =>
                      setFulfillmentMethod(e.target.value as FulfillmentMethod)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  >
                    <option value="UPS_SHIPPING">
                      {t('Envío UPS', 'UPS Shipping')}
                    </option>
                    <option value="LOCAL_PICKUP">
                      {t('Retiro Local', 'Local Pickup')}
                    </option>
                    <option value="OMAHA_DROPOFF">
                      {t('Visita en Taller', 'Workshop Visit')}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Falla evaluada', 'Evaluated fault')}
                  </label>
                  <input
                    type="text"
                    value={suspectedFault}
                    onChange={(e) => setSuspectedFault(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Tiempo estimado', 'Estimated turnaround')}
                  </label>
                  <input
                    type="text"
                    value={estimatedDays}
                    onChange={(e) => setEstimatedDays(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Síntoma reportado por el cliente', 'Client reported symptom')}
                  </label>
                  <textarea
                    rows={2}
                    value={issueDescription}
                    onChange={(e) => setIssueDescription(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Notas técnicas del taller', 'Workshop technical notes')}
                  </label>
                  <textarea
                    rows={2}
                    value={technicianNotes}
                    onChange={(e) => setTechnicianNotes(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Campo obligatorio de PIN único del Admin Máster */}
          <div className="rounded-2xl border-2 border-slate-950/15 bg-slate-50 p-4">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <KeyRound className="h-4 w-4 text-snap-green-dark" />
              {t(
                'PIN Único del Admin Máster (6 dígitos) *',
                'Unique Master Admin PIN (6 digits) *'
              )}
            </label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                value={masterPin}
                onChange={(e) =>
                  setMasterPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-4 pr-11 font-mono text-base font-black tracking-[0.35em] text-slate-950 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/25"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                aria-label={
                  showPin
                    ? t('Ocultar PIN', 'Hide PIN')
                    : t('Mostrar PIN', 'Show PIN')
                }
                className="absolute right-3 top-2.5 rounded-lg p-1 text-slate-500 hover:text-slate-900"
              >
                {showPin ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {t(
                'Solo el PIN único del Admin Máster autoriza modificar, archivar o eliminar órdenes.',
                'Only the unique Master Admin PIN authorizes modifying, archiving, or deleting orders.'
              )}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
              {error}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {t('Cancelar', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || masterPin.length !== 6}
              className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold transition disabled:opacity-50 ${
                mode === 'delete'
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-snap-green text-slate-950 hover:bg-snap-green-dark hover:text-white'
              }`}
            >
              {mode === 'delete' ? (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  {submitting
                    ? t('Eliminando...', 'Deleting...')
                    : t('Confirmar Eliminación', 'Confirm Deletion')}
                </>
              ) : mode === 'archive' ? (
                <>
                  <Archive className="h-3.5 w-3.5" />
                  {submitting
                    ? t('Archivando...', 'Archiving...')
                    : t('Confirmar Archivado', 'Confirm Archive')}
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  {submitting
                    ? t('Guardando...', 'Saving...')
                    : t('Guardar Cambios', 'Save Changes')}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  DollarSign,
  Home,
  Receipt,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import OrderReceiptAndWarranty from './OrderReceiptAndWarranty';
import { apiFetch } from '@/lib/api-client';
import {
  SALES_TAX_RATE,
  calculateOrderPaymentBreakdown,
  formatUsd,
  resolveOrderWarranty,
} from '@/lib/warranty';
import type { RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface DeliveryPaymentTechnicianControlProps {
  order: RepairOrder;
  workshopAddress?: WorkshopAddress;
  disabled?: boolean;
  onOrderFinalized: (updated: RepairOrder, message: string) => void;
}

const PAYMENT_METHOD_OPTIONS = [
  { id: 'cash', es: 'Efectivo', en: 'Cash' },
  { id: 'card', es: 'Tarjeta', en: 'Card' },
  { id: 'zelle', es: 'Zelle', en: 'Zelle' },
  { id: 'cashapp', es: 'Cash App / Venmo', en: 'Cash App / Venmo' },
  { id: 'transfer', es: 'Transferencia', en: 'Bank Transfer' },
];

export default function DeliveryPaymentTechnicianControl({
  order,
  workshopAddress,
  disabled = false,
  onOrderFinalized,
}: DeliveryPaymentTechnicianControlProps) {
  const { locale, t } = useLanguage();

  const initialBreakdown = useMemo(
    () => calculateOrderPaymentBreakdown(order),
    [order]
  );
  const initialWarrantyDays = resolveOrderWarranty(order).durationDays;

  const [repairCostInput, setRepairCostInput] = useState(
    String(initialBreakdown.repairCostUsd)
  );
  const [travelFeeInput, setTravelFeeInput] = useState(
    String(initialBreakdown.travelFeeUsd)
  );
  const [paymentMethod, setPaymentMethod] = useState(
    order.paymentReceipt?.paymentMethod ||
      (locale === 'en' ? 'Cash' : 'Efectivo')
  );
  const [warrantyDaysInput, setWarrantyDaysInput] = useState(
    String(initialWarrantyDays)
  );
  const [deliveryNotes, setDeliveryNotes] = useState(
    order.paymentReceipt?.deliveryNotes || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptExpanded, setReceiptExpanded] = useState(false);

  useEffect(() => {
    const nextBreakdown = calculateOrderPaymentBreakdown(order);
    setRepairCostInput(String(nextBreakdown.repairCostUsd));
    setTravelFeeInput(String(nextBreakdown.travelFeeUsd));
    setPaymentMethod(
      order.paymentReceipt?.paymentMethod ||
        (locale === 'en' ? 'Cash' : 'Efectivo')
    );
    setWarrantyDaysInput(String(resolveOrderWarranty(order).durationDays));
    setDeliveryNotes(order.paymentReceipt?.deliveryNotes || '');
    setErrorMsg(null);
    setReceiptExpanded(false);
  }, [order.orderNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsedRepairCost = Number(repairCostInput);
  const parsedTravelFee = Number(travelFeeInput);
  const liveBreakdown = calculateOrderPaymentBreakdown(order, {
    repairCostUsd: Number.isFinite(parsedRepairCost) && parsedRepairCost >= 0 ? parsedRepairCost : 0,
    travelFeeUsd: Number.isFinite(parsedTravelFee) && parsedTravelFee >= 0 ? parsedTravelFee : 0,
    taxRate: SALES_TAX_RATE,
  });

  const isFinalized = Boolean(order.deliveryConfirmation?.confirmed);
  const deliveryAddr =
    order.fulfillmentMethod === 'LOCAL_PICKUP'
      ? order.localPickup?.deliveryAddress || order.localPickup?.pickupAddress
      : undefined;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || submitting) return;

    const warrantyDays = Number(warrantyDaysInput);
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        order: RepairOrder;
        message: string;
      }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/confirm-delivery`,
        {
          method: 'POST',
          body: JSON.stringify({
            repairCostUsd: liveBreakdown.repairCostUsd,
            travelFeeUsd: liveBreakdown.travelFeeUsd,
            taxRate: SALES_TAX_RATE,
            paymentMethod: paymentMethod.trim() || (locale === 'en' ? 'Cash' : 'Efectivo'),
            warrantyDays:
              Number.isFinite(warrantyDays) && warrantyDays >= 0
                ? Math.round(warrantyDays)
                : initialWarrantyDays,
            deliveryNotes: deliveryNotes.trim() || undefined,
          }),
        }
      );
      onOrderFinalized(res.order, res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo completar el pago y generar el recibo.',
              'Could not complete payment and generate the receipt.'
            )
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (isFinalized) {
    const finalizedBreakdown = calculateOrderPaymentBreakdown(order);
    return (
      <div
        id="delivery-payment-panel"
        className="overflow-hidden rounded-2xl border-2 border-snap-green bg-slate-50"
      >
        <button
          type="button"
          aria-expanded={receiptExpanded}
          onClick={() => setReceiptExpanded((prev) => !prev)}
          className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition hover:bg-slate-100 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snap-green text-slate-950 shadow-sm">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-snap-green-dark">
                {t(
                  'Entrega / Pago Completado · Recibo Oficial Emitido',
                  'Delivery / Payment Completed · Official Receipt Issued'
                )}
              </p>
              <h3 className="mt-0.5 text-base font-black text-slate-950">
                {t(
                  `Total cobrado: $${formatUsd(finalizedBreakdown.totalUsd)} USD`,
                  `Total collected: $${formatUsd(finalizedBreakdown.totalUsd)} USD`
                )}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {t(
                  'La versión digital ya quedó guardada en la base de datos. Haz clic para ver, imprimir o descargar el recibo y la garantía.',
                  'The digital copy is safely saved in the database. Click to view, print, or download the receipt and warranty.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-[11px] font-extrabold text-snap-green-deep ring-1 ring-snap-green-border">
              <Database className="h-3.5 w-3.5" />
              {t('Copia digital en BD', 'Digital copy in DB')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-900">
              <Receipt className="h-3.5 w-3.5 text-snap-green-dark" />
              {receiptExpanded
                ? t('Ocultar Recibo y Garantía', 'Hide Receipt & Warranty')
                : t('Ver Recibo y Garantía', 'View Receipt & Warranty')}
              {receiptExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </span>
          </div>
        </button>

        {receiptExpanded && (
          <div className="border-t border-snap-green-border p-4 sm:p-5">
            <OrderReceiptAndWarranty
              order={order}
              workshopAddress={workshopAddress}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <form
      id="delivery-payment-panel"
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border-2 border-snap-green bg-slate-50 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <Receipt className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-snap-green-dark">
              {t('Paso Final · Entrega / Pago', 'Final Step · Delivery / Payment')}
            </p>
            <h3 className="text-base font-black text-slate-950">
              {t(
                'Cobro en Entrega y Recibo Oficial',
                'Delivery Payment & Official Receipt'
              )}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {t(
                'Calcula el arreglo + costo de viaje + 7% de impuestos (taxes), guarda la copia digital en base de datos y genera el recibo imprimible con espacio de firma para el cliente.',
                'Calculates repair cost + travel fee + 7% sales tax, saves the digital copy to the database, and generates a printable receipt with a delivery signature line for the client.'
              )}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-snap-green px-3 py-1 text-[11px] font-black text-slate-950">
          {t('Taxes 7%', '7% Tax')}
        </span>
      </div>

      {/* Dirección de entrega a domicilio (cuando es Retiro y Entrega Local) */}
      {deliveryAddr && (
        <div className="flex items-start gap-2.5 rounded-xl border border-snap-green-border bg-white px-3.5 py-2.5 text-xs">
          <Home className="mt-0.5 h-4 w-4 shrink-0 text-snap-green-dark" />
          <div>
            <p className="font-extrabold text-slate-900">
              {t('Dirección de entrega en domicilio:', 'Home delivery address:')}
            </p>
            <p className="mt-0.5 font-semibold text-slate-700">
              {deliveryAddr.streetAddress}, {deliveryAddr.city}, {deliveryAddr.state}{' '}
              {deliveryAddr.zipCode}
            </p>
            {deliveryAddr.referenceNotes && (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {deliveryAddr.referenceNotes}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Inputs editables: Costo del arreglo + Costo de viaje */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            {t('Costo del Arreglo (USD)', 'Repair Cost (USD)')}
          </label>
          <div className="relative">
            <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="number"
              step="0.01"
              min={0}
              disabled={disabled || submitting}
              value={repairCostInput}
              onChange={(e) => setRepairCostInput(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 font-mono text-sm font-extrabold text-slate-950 outline-none focus:border-snap-green disabled:opacity-60"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Truck className="h-3.5 w-3.5 text-snap-green-dark" />
            {t('Costo de Viaje (USD)', 'Travel Fee (USD)')}
          </label>
          <div className="relative">
            <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="number"
              step="0.01"
              min={0}
              disabled={disabled || submitting}
              value={travelFeeInput}
              onChange={(e) => setTravelFeeInput(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 font-mono text-sm font-extrabold text-slate-950 outline-none focus:border-snap-green disabled:opacity-60"
            />
          </div>
        </div>
      </div>

      {/* Desglose en vivo con Taxes 7% */}
      <div className="space-y-1.5 rounded-2xl border border-snap-green-border bg-white p-4 text-xs">
        <div className="flex items-center justify-between text-slate-600">
          <span>{t('Costo del arreglo:', 'Repair cost:')}</span>
          <span className="font-mono font-bold text-slate-900">
            ${formatUsd(liveBreakdown.repairCostUsd)} USD
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-600">
          <span>{t('Costo de viaje:', 'Travel fee:')}</span>
          <span className="font-mono font-bold text-slate-900">
            ${formatUsd(liveBreakdown.travelFeeUsd)} USD
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 text-slate-700">
          <span className="font-bold">{t('Subtotal:', 'Subtotal:')}</span>
          <span className="font-mono font-bold text-slate-900">
            ${formatUsd(liveBreakdown.subtotalUsd)} USD
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-600">
          <span>{t('Taxes (7%):', 'Sales Tax (7%):')}</span>
          <span className="font-mono font-bold text-slate-900">
            ${formatUsd(liveBreakdown.taxAmountUsd)} USD
          </span>
        </div>
        <div className="flex items-center justify-between border-t-2 border-snap-green-border pt-2.5 text-base font-black text-slate-950">
          <span>{t('TOTAL A PAGAR', 'TOTAL DUE')}</span>
          <span className="font-mono text-lg text-snap-green-dark">
            ${formatUsd(liveBreakdown.totalUsd)} USD
          </span>
        </div>
      </div>

      {/* Método de pago y días de garantía */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            {t('Método de Pago Recibido', 'Payment Method Received')}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {PAYMENT_METHOD_OPTIONS.map((opt) => {
              const label = locale === 'en' ? opt.en : opt.es;
              const selected =
                paymentMethod.trim().toLowerCase() === label.toLowerCase();
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled || submitting}
                  onClick={() => setPaymentMethod(label)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    selected
                      ? 'bg-snap-green text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-snap-green'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            disabled={disabled || submitting}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            placeholder={t('Ej. Efectivo, Tarjeta, Zelle...', 'e.g. Cash, Card, Zelle...')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-snap-green-dark" />
            {t('Garantía Asignada (días)', 'Assigned Warranty (days)')}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[0, 30, 60, 90, 180, 365].map((days) => (
              <button
                key={days}
                type="button"
                disabled={disabled || submitting}
                onClick={() => setWarrantyDaysInput(String(days))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  Number(warrantyDaysInput) === days
                    ? 'bg-snap-green text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-700 hover:border-snap-green'
                }`}
              >
                {days === 0
                  ? t('Sin garantía', 'None')
                  : `${days}d`}
              </button>
            ))}
          </div>
          <input
            type="number"
            min={0}
            max={1095}
            disabled={disabled || submitting}
            value={warrantyDaysInput}
            onChange={(e) => setWarrantyDaysInput(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
          />
        </div>
      </div>

      {/* Nota opcional de entrega */}
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700">
          {t('Nota de entrega (opcional)', 'Delivery note (optional)')}
        </label>
        <input
          type="text"
          disabled={disabled || submitting}
          value={deliveryNotes}
          onChange={(e) => setDeliveryNotes(e.target.value)}
          placeholder={t(
            'Ej. Equipo probado frente al cliente y entregado conforme...',
            'e.g. Device tested in front of client and delivered in working order...'
          )}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
        />
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11px] font-semibold text-slate-600">
          {t(
            'Al confirmar se guarda la versión digital en la base de datos y se habilita el recibo imprimible con espacio de firma para el cliente.',
            'Confirming saves the digital copy to the database and unlocks the printable receipt with a delivery signature line for the client.'
          )}
        </p>
        <button
          type="submit"
          disabled={disabled || submitting}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
        >
          <Receipt className="h-4 w-4 shrink-0" />
          <span>
            {submitting
              ? t('Guardando recibo...', 'Saving receipt...')
              : t(
                  `Cobrar $${formatUsd(liveBreakdown.totalUsd)} y Emitir Recibo`,
                  `Collect $${formatUsd(liveBreakdown.totalUsd)} & Issue Receipt`
                )}
          </span>
        </button>
      </div>
    </form>
  );
}

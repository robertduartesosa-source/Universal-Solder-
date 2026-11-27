'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  Mail,
  PackageCheck,
  Pencil,
  Phone,
  Receipt,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import BarcodeDisplay from '@/components/BarcodeDisplay';
import DataMatrixDisplay from '@/components/DataMatrixDisplay';
import FinalRepairSummaryControl from '@/components/FinalRepairSummaryControl';
import OrderPinActionModal from '@/components/OrderPinActionModal';
import OrderReceiptAndWarranty from '@/components/OrderReceiptAndWarranty';
import WarrantyScanBanner from '@/components/WarrantyScanBanner';
import { apiFetch } from '@/lib/api-client';
import { getCategoryLabel, getStageDefinition } from '@/lib/stages';
import { computeWarrantyState, isOrderWarrantyAndReceiptUnlocked } from '@/lib/warranty';
import type { RepairOrder, WorkshopAddress } from '@/types/snapfix';

interface MasterArchivedOrdersPanelProps {
  orders: RepairOrder[];
  workshopAddress?: WorkshopAddress;
  loading: boolean;
  onArchivedOrdersChange: (nextArchived: RepairOrder[]) => void;
  onOrderRestored: (restored: RepairOrder) => void;
}

function formatArchivedDate(iso?: string, locale: 'es' | 'en' = 'es'): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function MasterArchivedOrdersPanel({
  orders,
  workshopAddress,
  loading,
  onArchivedOrdersChange,
  onOrderRestored,
}: MasterArchivedOrdersPanelProps) {
  const { locale, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(
    orders[0]?.orderNumber ?? null
  );
  const [showReceipt, setShowReceipt] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pinModal, setPinModal] = useState<{
    order: RepairOrder;
    mode: 'edit' | 'delete';
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filtered = orders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.barcodeId.toLowerCase().includes(q) ||
      (o.warranty?.warrantyCode?.toLowerCase().includes(q) ?? false) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerEmail.toLowerCase().includes(q) ||
      o.device.brand.toLowerCase().includes(q) ||
      o.device.model.toLowerCase().includes(q)
    );
  });

  const activeOrder =
    filtered.find((o) => o.orderNumber === selectedOrderNumber) ??
    filtered[0] ??
    null;

  async function handleRestore(order: RepairOrder) {
    setRestoring(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/archive`,
        {
          method: 'PATCH',
          body: JSON.stringify({ archived: false }),
        }
      );
      onArchivedOrdersChange(
        orders.filter((o) => o.orderNumber !== order.orderNumber)
      );
      onOrderRestored(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `Orden ${order.orderNumber} restaurada a las bandejas activas del taller.`,
          `Order ${order.orderNumber} restored to active workshop queues.`
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo restaurar la orden.', 'Could not restore order.'),
      });
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Encabezado de Archivadas */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
            <Archive className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-black tracking-tight text-slate-950">
              {t('Órdenes Archivadas (Admin Máster)', 'Archived Orders (Master Admin)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'Historial conservado en la base de datos. Ocultas en todas las bandejas del taller y admin activo, pero siempre visibles para el cliente.',
                'History preserved in records. Hidden from all active workshop and admin queues, while always remaining visible to the client.'
              )}
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              'Buscar archivada (SFX, cliente, equipo)...',
              'Search archived (SFX, client, device)...'
            )}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 outline-none focus:border-snap-green"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('Limpiar búsqueda', 'Clear search')}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Lista izquierda */}
        <div className="space-y-2.5 lg:col-span-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            {t('Archivo Histórico', 'Archive History')} ({filtered.length})
          </p>

          {loading ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              {t('Cargando órdenes archivadas...', 'Loading archived orders...')}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
              <Archive className="mx-auto mb-2 h-7 w-7 text-slate-400" />
              {t(
                'No hay órdenes archivadas en este momento.',
                'There are no archived orders right now.'
              )}
            </div>
          ) : (
            <div className="max-h-[720px] space-y-2.5 overflow-y-auto pr-1">
              {filtered.map((item) => {
                const active = activeOrder?.orderNumber === item.orderNumber;
                const stageDef = getStageDefinition(item.currentStage, item.fulfillmentMethod);
                return (
                  <button
                    key={item.orderNumber}
                    type="button"
                    onClick={() => {
                      setSelectedOrderNumber(item.orderNumber);
                      setShowReceipt(false);
                      setFeedback(null);
                    }}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-slate-950">
                        {item.orderNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.deliveryConfirmation?.confirmed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                            <PackageCheck className="h-3 w-3" />
                            {t('Recibida', 'Received')}
                          </span>
                        )}
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {t('Etapa', 'Stage')} {stageDef.stepNumber}/6
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-slate-950">
                      {item.device.brand} {item.device.model}
                    </p>
                    <p className="text-xs text-slate-500">{item.customerName}</p>
                    <p className="mt-1.5 text-[11px] font-semibold text-slate-400">
                      {t('Archivada:', 'Archived:')}{' '}
                      {formatArchivedDate(item.archivedAt, locale)}
                      {item.archivedByName ? ` · ${item.archivedByName}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Detalle derecho */}
        <div className="lg:col-span-7">
          {!activeOrder ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center text-sm text-slate-500">
              <Archive className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              {t(
                'Selecciona una orden archivada para inspeccionarla, restaurarla, modificarla o eliminarla.',
                'Select an archived order to inspect, restore, edit, or permanently delete it.'
              )}
            </div>
          ) : (
            <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                      {activeOrder.orderNumber}
                    </span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                      {t('Archivada', 'Archived')} ·{' '}
                      {formatArchivedDate(activeOrder.archivedAt, locale)}
                    </span>
                    {activeOrder.deliveryConfirmation?.confirmed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-3 py-1 text-xs font-extrabold text-slate-950">
                        <PackageCheck className="h-3.5 w-3.5" />
                        {t('Recibida · Confirmada', 'Received · Confirmed')}
                        {activeOrder.deliveryConfirmation.confirmedByName
                          ? ` (${activeOrder.deliveryConfirmation.confirmedByName})`
                          : ''}
                      </span>
                    )}
                    <span className="rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
                      {getCategoryLabel(activeOrder.device.category, locale)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-2xl font-black text-slate-950">
                    {activeOrder.device.brand} {activeOrder.device.model}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t(
                      'Visible para el cliente en su Portal · Oculta en colas activas',
                      'Visible in Client Portal · Hidden from active queues'
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleRestore(activeOrder)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    {restoring
                      ? t('Restaurando...', 'Restoring...')
                      : t('Restaurar al Taller', 'Restore to Workshop')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPinModal({ order: activeOrder, mode: 'edit' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-snap-green"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t('Modificar', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPinModal({ order: activeOrder, mode: 'delete' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('Eliminar', 'Delete')}
                  </button>
                  {isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                    <button
                      type="button"
                      onClick={() => setShowReceipt((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:border-slate-900"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      {t('Recibo / Garantía', 'Receipt / Warranty')}
                    </button>
                  )}
                  <Link
                    href={`/track/${encodeURIComponent(activeOrder.orderNumber)}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:border-slate-900"
                  >
                    {t('Vista Cliente', 'Client View')}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {/* Información del cliente */}
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div className="flex items-center gap-2">
                  <UserIcon className="h-4 w-4 text-snap-green-dark" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {t('Cliente', 'Client')}
                    </p>
                    <p className="truncate font-extrabold text-slate-950">
                      {activeOrder.customerName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-slate-500" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {t('Correo', 'Email')}
                    </p>
                    <p className="truncate font-bold text-slate-900">
                      {activeOrder.customerEmail}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-slate-500" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {t('Teléfono', 'Phone')}
                    </p>
                    <p className="truncate font-bold text-slate-900">
                      {activeOrder.customerPhone || t('No registrado', 'Not provided')}
                    </p>
                  </div>
                </div>
              </div>

              <WarrantyScanBanner order={activeOrder} />

              {showReceipt && isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <OrderReceiptAndWarranty
                    order={activeOrder}
                    workshopAddress={workshopAddress}
                  />
                </div>
              )}

              <FinalRepairSummaryControl
                order={activeOrder}
                onOrderUpdated={(updated, message) => {
                  onArchivedOrdersChange(
                    orders.map((o) =>
                      o.orderNumber === updated.orderNumber ? updated : o
                    )
                  );
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              <div className="space-y-4 border-t border-slate-100 pt-4">
                <div
                  className={`grid gap-4 ${
                    isOrderWarrantyAndReceiptUnlocked(activeOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <BarcodeDisplay
                    value={activeOrder.barcodeId}
                    label={t('Etiqueta Interna Taller', 'Internal Workshop Tag')}
                    height={48}
                    width={1.7}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                    <BarcodeDisplay
                      value={computeWarrantyState(activeOrder).warrantyCode}
                      label={t('Etiqueta de Garantía', 'Warranty Tag')}
                      height={48}
                      width={1.7}
                      compact
                      showPrint
                    />
                  )}
                </div>
                <div
                  className={`grid gap-4 ${
                    isOrderWarrantyAndReceiptUnlocked(activeOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <DataMatrixDisplay
                    value={activeOrder.barcodeId}
                    label={t('Data Matrix · Taller', 'Data Matrix · Workshop')}
                    size={84}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                    <DataMatrixDisplay
                      value={computeWarrantyState(activeOrder).warrantyCode}
                      label={t('Data Matrix · Garantía', 'Data Matrix · Warranty')}
                      size={84}
                      compact
                      showPrint
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <OrderPinActionModal
        order={pinModal?.order ?? null}
        mode={pinModal?.mode ?? null}
        onClose={() => setPinModal(null)}
        onOrderUpdated={(updated) => {
          onArchivedOrdersChange(
            orders.map((o) => (o.orderNumber === updated.orderNumber ? updated : o))
          );
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${updated.orderNumber} modificada correctamente.`,
              `Order ${updated.orderNumber} updated successfully.`
            ),
          });
        }}
        onOrderDeleted={(orderNumber) => {
          onArchivedOrdersChange(
            orders.filter((o) => o.orderNumber !== orderNumber)
          );
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${orderNumber} eliminada permanentemente.`,
              `Order ${orderNumber} permanently deleted.`
            ),
          });
        }}
      />
    </div>
  );
}

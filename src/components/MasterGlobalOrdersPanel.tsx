'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ScanBarcode,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Search,
  DollarSign,
  UserCheck,
  UserMinus,
  Hand,
  Truck,
  Package,
  PackageCheck,
  Clock,
  ClipboardList,
  X,
  ShieldCheck,
  Receipt,
  Pencil,
  Trash2,
  Archive,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import BarcodeDisplay from '@/components/BarcodeDisplay';
import DataMatrixDisplay from '@/components/DataMatrixDisplay';
import DeliveryPaymentTechnicianControl from '@/components/DeliveryPaymentTechnicianControl';
import FinalRepairSummaryControl from '@/components/FinalRepairSummaryControl';
import LocalPickupTechnicianControl from '@/components/LocalPickupTechnicianControl';
import MaintenanceAlertControl from '@/components/MaintenanceAlertControl';
import OrderHistoryAndCommentsPanel from '@/components/OrderHistoryAndCommentsPanel';
import OrderPinActionModal from '@/components/OrderPinActionModal';
import OrderReceiptAndWarranty from '@/components/OrderReceiptAndWarranty';
import RepairPhotosTechnicianControl from '@/components/RepairPhotosTechnicianControl';
import TechnicianDiagnosticBuilder from '@/components/TechnicianDiagnosticBuilder';
import { emitScanErrorStrip } from '@/components/GlobalBarcodeScannerListener';
import { apiFetch } from '@/lib/api-client';
import { isCanonicalOrderKey, isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import {
  ORDER_STAGES,
  getAdvanceStageButtonLabel,
  getCategoryLabel,
  getNextStage,
  getPreviousStage,
  getStageDefinition,
  getStageProgress,
} from '@/lib/stages';
import {
  canMasterAdminConfigureWarrantyAndReceipt,
  computeWarrantyState,
  getLocalizedPaymentMethod,
  getLocalizedWarrantyTerms,
  hasDeviceReachedWorkshop,
  isOrderWarrantyAndReceiptUnlocked,
  resolveOrderReceipt,
} from '@/lib/warranty';
import type {
  OrderStage,
  RepairOrder,
  ScanMethod,
  UserProfile,
  WorkshopAddress,
} from '@/types/snapfix';

interface MasterGlobalOrdersPanelProps {
  orders: RepairOrder[];
  technicians: UserProfile[];
  workshopAddress?: WorkshopAddress;
  loading: boolean;
  onOrdersChange: (nextOrders: RepairOrder[]) => void;
  onOrderArchived?: (archivedOrder: RepairOrder) => void;
  onOrderDeleted?: (orderNumber: string) => void;
}

type AssignmentFilter = 'ALL' | 'IN_TRANSIT_OR_UNASSIGNED' | 'ASSIGNED';

export default function MasterGlobalOrdersPanel({
  orders,
  technicians,
  workshopAddress,
  loading,
  onOrdersChange,
  onOrderArchived,
  onOrderDeleted,
}: MasterGlobalOrdersPanelProps) {
  const { locale, t } = useLanguage();

  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(
    orders[0]?.orderNumber ?? null
  );
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>('ALL');
  const [techFilter, setTechFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<OrderStage | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedTechId, setSelectedTechId] = useState<string>('');
  const [assigning, setAssigning] = useState(false);
  const [claimingOrderNum, setClaimingOrderNum] = useState<string | null>(null);

  const [noteInput, setNoteInput] = useState('');
  const [finalPriceInput, setFinalPriceInput] = useState('');
  const [techNotesInput, setTechNotesInput] = useState('');
  const [updatingStage, setUpdatingStage] = useState(false);
  const [lookedUpArchivedOrder, setLookedUpArchivedOrder] =
    useState<RepairOrder | null>(null);

  // Garantía estimada asignada y Recibo de Pago (control exclusivo Admin Máster)
  const [warrantyDaysInput, setWarrantyDaysInput] = useState('90');
  const [warrantyTermsInput, setWarrantyTermsInput] = useState('');
  const [warrantyVoidedInput, setWarrantyVoidedInput] = useState(false);
  const [warrantyActivateNow, setWarrantyActivateNow] = useState(false);
  const [paymentStatusInput, setPaymentStatusInput] = useState<'PENDING' | 'PAID'>('PENDING');
  const [paymentMethodInput, setPaymentMethodInput] = useState('');
  const [savingWarranty, setSavingWarranty] = useState(false);
  const [showReceiptAndWarranty, setShowReceiptAndWarranty] = useState(false);
  const [pinModal, setPinModal] = useState<{
    order: RepairOrder;
    mode: 'edit' | 'delete' | 'archive';
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const autoScanTimerRef = useRef<number | null>(null);
  const lastScannedAtRef = useRef<number>(0);

  const filteredOrders = orders.filter((o) => {
    if (assignmentFilter === 'IN_TRANSIT_OR_UNASSIGNED' && o.assignedTechnicianId) {
      return false;
    }
    if (assignmentFilter === 'ASSIGNED' && !o.assignedTechnicianId) {
      return false;
    }
    if (techFilter === 'UNASSIGNED' && o.assignedTechnicianId) {
      return false;
    }
    if (techFilter !== 'ALL' && techFilter !== 'UNASSIGNED') {
      if (o.assignedTechnicianId !== techFilter) return false;
    }
    if (stageFilter !== 'ALL' && o.currentStage !== stageFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matches =
        o.orderNumber.toLowerCase().includes(q) ||
        o.barcodeId.toLowerCase().includes(q) ||
        (o.warranty?.warrantyCode?.toLowerCase().includes(q) ?? false) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.device.brand.toLowerCase().includes(q) ||
        o.device.model.toLowerCase().includes(q) ||
        (o.assignedTechnicianName?.toLowerCase().includes(q) ?? false) ||
        (o.shippingLabel?.upsTrackingNumber.toLowerCase().includes(q) ?? false);
      if (!matches) return false;
    }
    return true;
  });

  const selectedOrder =
    lookedUpArchivedOrder ??
    filteredOrders.find((o) => o.orderNumber === selectedOrderNumber) ??
    filteredOrders[0] ??
    null;

  useEffect(() => {
    if (!selectedOrderNumber && filteredOrders.length > 0) {
      setSelectedOrderNumber(filteredOrders[0].orderNumber);
    }
  }, [filteredOrders, selectedOrderNumber]);

  useEffect(() => {
    if (selectedOrder) {
      setSelectedTechId(selectedOrder.assignedTechnicianId || '');
      setFinalPriceInput(
        selectedOrder.quote.finalPriceUsd ? String(selectedOrder.quote.finalPriceUsd) : ''
      );
      setTechNotesInput(selectedOrder.diagnostic.technicianNotes || '');
      const w = computeWarrantyState(selectedOrder);
      const r = resolveOrderReceipt(selectedOrder);
      setWarrantyDaysInput(String(w.durationDays));
      setWarrantyTermsInput(getLocalizedWarrantyTerms(w.terms, locale));
      setWarrantyVoidedInput(w.voided);
      setWarrantyActivateNow(false);
      setPaymentStatusInput(r.status);
      setPaymentMethodInput(getLocalizedPaymentMethod(r.paymentMethod, locale));
    }
    // Solo reinicia los campos editables al cambiar de orden o idioma para no borrar texto mientras se escribe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrder?.orderNumber, locale]);

  function replaceOrder(updated: RepairOrder) {
    if (updated.archived) {
      setLookedUpArchivedOrder(updated);
      return;
    }
    const exists = orders.some((o) => o.orderNumber === updated.orderNumber);
    const next = exists
      ? orders.map((o) => (o.orderNumber === updated.orderNumber ? updated : o))
      : [updated, ...orders];
    onOrdersChange(next);
    setSelectedOrderNumber(updated.orderNumber);
  }

  function removeOrder(orderNumber: string) {
    const next = orders.filter((o) => o.orderNumber !== orderNumber);
    onOrdersChange(next);
    if (selectedOrderNumber === orderNumber) {
      setSelectedOrderNumber(next[0]?.orderNumber ?? null);
    }
  }

  async function handleBarcodeLookup(code: string, via: ScanMethod = 'BARCODE_SCANNER') {
    const cleaned = normalizeOrderKey(code);
    if (!cleaned) return;
    if (autoScanTimerRef.current) {
      window.clearTimeout(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }
    setFeedback(null);
    try {
      const res = await apiFetch<{
        order: RepairOrder;
        lookupType?: 'ORDER' | 'WARRANTY';
      }>(`/api/orders/${encodeURIComponent(cleaned)}?workshop=1`);
      const isWarrantyScan = res.lookupType === 'WARRANTY' || isWarrantyKey(cleaned);
      if (res.order.archived) {
        setLookedUpArchivedOrder(res.order);
      } else {
        setLookedUpArchivedOrder(null);
        setAssignmentFilter('ALL');
        setStageFilter('ALL');
        setTechFilter('ALL');
        replaceOrder(res.order);
      }
      setSearchQuery(isWarrantyScan ? cleaned : res.order.orderNumber);
      setFeedback({
        type: 'success',
        text: res.order.archived
          ? t(
              `Orden ${res.order.orderNumber} encontrada en historial archivado${res.order.deliveryConfirmation?.confirmed ? ' (Recibida)' : ''} · Mostrando información completa.`,
              `Order ${res.order.orderNumber} found in archived records${res.order.deliveryConfirmation?.confirmed ? ' (Received)' : ''} · Showing full information.`
            )
          : isWarrantyScan
            ? t(
                `Garantía ${cleaned} verificada · Orden ${res.order.orderNumber} (${via === 'CAMERA_SCAN' ? 'Cámara' : 'Escáner'}).`,
                `Warranty ${cleaned} verified · Order ${res.order.orderNumber} (${via === 'CAMERA_SCAN' ? 'Camera' : 'Scanner'}).`
              )
            : t(
                `Orden ${res.order.orderNumber} localizada (${via === 'CAMERA_SCAN' ? 'Cámara' : 'Escáner'}).`,
                `Order ${res.order.orderNumber} located (${via === 'CAMERA_SCAN' ? 'Camera' : 'Scanner'}).`
              ),
      });
      setTimeout(() => {
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.select();
        }
      }, 20);
    } catch {
      emitScanErrorStrip({
        code: cleaned,
        message: isWarrantyKey(cleaned)
          ? t('Garantía / Orden no encontrada', 'Warranty / Order not found')
          : t('Orden no encontrada', 'Order not found'),
      });
      setSearchQuery('');
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
    }
  }

  function handleSearchChange(rawValue: string) {
    const now = Date.now();
    const isRapid = lastScannedAtRef.current > 0 && now - lastScannedAtRef.current <= 95;
    lastScannedAtRef.current = now;
    setSearchQuery(rawValue);

    if (autoScanTimerRef.current) {
      window.clearTimeout(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }

    const normalized = normalizeOrderKey(rawValue);
    if (isRapid && isCanonicalOrderKey(normalized)) {
      autoScanTimerRef.current = window.setTimeout(() => {
        void handleBarcodeLookup(normalized, 'BARCODE_SCANNER');
      }, 160);
    }
  }

  async function submitAssignment(technicianId: string | null) {
    if (!selectedOrder) return;
    setAssigning(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(selectedOrder.orderNumber)}/assign`,
        {
          method: 'PATCH',
          body: JSON.stringify({ technicianId }),
        }
      );
      replaceOrder(res.order);
      setFeedback({
        type: 'success',
        text: res.order.assignedTechnicianName
          ? t(
              `Orden ${res.order.orderNumber} marcada como Reclamada y asignada exclusivamente a ${res.order.assignedTechnicianName}.`,
              `Order ${res.order.orderNumber} marked as Claimed and assigned exclusively to ${res.order.assignedTechnicianName}.`
            )
          : t(
              `Orden ${res.order.orderNumber} desasignada y marcada como Disponible.`,
              `Order ${res.order.orderNumber} unassigned and marked as Available.`
            ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo asignar el técnico.', 'Could not assign technician.'),
      });
    } finally {
      setAssigning(false);
    }
  }

  async function handleAssignTechnician(e: React.FormEvent) {
    e.preventDefault();
    await submitAssignment(selectedTechId.trim() ? selectedTechId.trim() : null);
  }

  async function handleClaimOrder(targetOrder: RepairOrder) {
    setClaimingOrderNum(targetOrder.orderNumber);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(targetOrder.orderNumber)}/claim`,
        { method: 'POST' }
      );
      replaceOrder(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `¡Orden ${res.order.orderNumber} reclamada! Ahora está asignada a tu cola.`,
          `Order ${res.order.orderNumber} claimed! It is now assigned to you.`
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo reclamar la orden.', 'Could not claim order.'),
      });
    } finally {
      setClaimingOrderNum(null);
    }
  }

  async function handleSaveWarrantyAndReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingWarranty(true);
    setFeedback(null);
    try {
      const parsedDays = Math.max(0, Math.min(1095, Number(warrantyDaysInput) || 0));
      const parsedAmount = finalPriceInput.trim() ? Number(finalPriceInput.trim()) : undefined;
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(selectedOrder.orderNumber)}/warranty`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            durationDays: parsedDays,
            terms: warrantyTermsInput.trim() || undefined,
            activateNow: warrantyActivateNow,
            voided: warrantyVoidedInput,
            paymentStatus: paymentStatusInput,
            paymentMethod: paymentMethodInput.trim() || undefined,
            amountUsd: parsedAmount && parsedAmount > 0 ? parsedAmount : undefined,
          }),
        }
      );
      replaceOrder(res.order);
      setWarrantyActivateNow(false);
      const updatedWarranty = computeWarrantyState(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `Garantía asignada (${updatedWarranty.durationDays} días · ${updatedWarranty.warrantyCode}) y recibo de pago actualizados.`,
          `Assigned warranty (${updatedWarranty.durationDays} days · ${updatedWarranty.warrantyCode}) and payment receipt updated.`
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo actualizar la garantía y el recibo.',
                'Could not update warranty and receipt.'
              ),
      });
    } finally {
      setSavingWarranty(false);
    }
  }

  async function handleUpdateStage(
    targetStage: OrderStage,
    scannedVia: ScanMethod = 'MANUAL',
    isStepBack = false
  ) {
    if (!selectedOrder) return;
    setUpdatingStage(true);
    setFeedback(null);
    try {
      const parsedPrice = finalPriceInput.trim()
        ? Number(finalPriceInput.trim())
        : undefined;
      const payload = isStepBack
        ? {
            nextStage: targetStage,
            scannedVia,
          }
        : {
            nextStage: targetStage,
            note: noteInput.trim() || undefined,
            scannedVia,
            finalPriceUsd: parsedPrice && parsedPrice > 0 ? parsedPrice : undefined,
            technicianNotes: techNotesInput.trim() || undefined,
          };
      const res = await apiFetch<{
        order: RepairOrder;
        deliveryEmailSent?: boolean;
      }>(
        `/api/orders/${encodeURIComponent(selectedOrder.orderNumber)}/stage`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      if (res.order.archived) {
        setLookedUpArchivedOrder(res.order);
      } else {
        replaceOrder(res.order);
      }
      if (!isStepBack) {
        setNoteInput('');
      }
      const stageDef = getStageDefinition(targetStage, res.order.fulfillmentMethod);
      const stageLabel = locale === 'en' ? stageDef.labelEn : stageDef.label;
      setFeedback({
        type: 'success',
        text: isStepBack
          ? t(
              `Orden ${res.order.orderNumber} regresada a la etapa anterior: "${stageLabel}".`,
              `Order ${res.order.orderNumber} reverted to previous stage: "${stageLabel}".`
            )
          : targetStage === 'READY_OR_SHIPPED' && res.deliveryEmailSent
            ? t(
                `Orden ${res.order.orderNumber} marcada como "${stageLabel}". Se envió correo al cliente para confirmar su recepción.`,
                `Order ${res.order.orderNumber} marked as "${stageLabel}". Confirmation email sent to client.`
              )
            : t(
                `Orden ${res.order.orderNumber} actualizada a "${stageLabel}".`,
                `Order ${res.order.orderNumber} updated to "${stageLabel}".`
              ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar la etapa.', 'Could not update stage.'),
      });
    } finally {
      setUpdatingStage(false);
    }
  }

  function handleOrderDeliveryFinalized(updated: RepairOrder, message: string) {
    onOrdersChange(orders.filter((o) => o.orderNumber !== updated.orderNumber));
    setLookedUpArchivedOrder(updated);
    onOrderArchived?.(updated);
    setFeedback({
      type: 'success',
      text: message,
    });
  }

  const unassignedCount = orders.filter((o) => !o.assignedTechnicianId).length;
  const assignedCount = orders.filter((o) => Boolean(o.assignedTechnicianId)).length;
  const completedCount = orders.filter((o) => o.currentStage === 'READY_OR_SHIPPED').length;

  const selectedStageProgress = selectedOrder
    ? getStageProgress(selectedOrder.currentStage, selectedOrder.fulfillmentMethod)
    : null;
  const isSelectedReadyForWorkshopStages = Boolean(
    selectedOrder &&
      (!selectedOrder.evaluationStatus ||
        selectedOrder.evaluationStatus === 'FULFILLMENT_CONFIRMED')
  );
  const prevStageKey = selectedOrder
    ? getPreviousStage(selectedOrder.currentStage, selectedOrder.fulfillmentMethod)
    : null;
  const prevStageDef =
    prevStageKey && selectedOrder
      ? getStageDefinition(prevStageKey, selectedOrder.fulfillmentMethod)
      : null;
  const canUndoLocalPickupReturn = Boolean(
    selectedOrder &&
      selectedOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
      selectedOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
      selectedOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' &&
      selectedOrder.localPickup?.devicePickedUp
  );
  const nextStageKey = selectedOrder
    ? getNextStage(selectedOrder.currentStage, selectedOrder.fulfillmentMethod)
    : null;
  const nextStageDef =
    nextStageKey && selectedOrder
      ? getStageDefinition(nextStageKey, selectedOrder.fulfillmentMethod)
      : null;
  const missingRepairPhotosForNextStage = Boolean(
    selectedOrder &&
      nextStageKey === 'REPAIR_COMPLETED_QA' &&
      (!selectedOrder.repairPhotos?.beforePhoto || !selectedOrder.repairPhotos?.afterPhoto)
  );

  const masterKpis = [
    {
      key: 'ALL',
      label: t('Órdenes Globales', 'Total Orders'),
      value: orders.length,
      valueClass: 'text-slate-950',
      active: assignmentFilter === 'ALL' && stageFilter === 'ALL' && techFilter === 'ALL',
      onClick: () => {
        setAssignmentFilter('ALL');
        setStageFilter('ALL');
        setTechFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'AVAILABLE',
      label: t('Disponibles para Reclamar', 'Available to Claim'),
      value: unassignedCount,
      valueClass: 'text-amber-800',
      active: assignmentFilter === 'IN_TRANSIT_OR_UNASSIGNED' && stageFilter === 'ALL',
      onClick: () => {
        setAssignmentFilter('IN_TRANSIT_OR_UNASSIGNED');
        setStageFilter('ALL');
        setTechFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'CLAIMED',
      label: t('Reclamadas / Asignadas', 'Claimed / Assigned'),
      value: assignedCount,
      valueClass: 'text-snap-green-dark',
      active: assignmentFilter === 'ASSIGNED' && stageFilter === 'ALL',
      onClick: () => {
        setAssignmentFilter('ASSIGNED');
        setStageFilter('ALL');
        setTechFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'READY_OR_SHIPPED',
      label: t('Listas / Enviadas', 'Ready / Shipped'),
      value: completedCount,
      valueClass: 'text-slate-950',
      active: stageFilter === 'READY_OR_SHIPPED' && assignmentFilter === 'ALL',
      onClick: () => {
        setAssignmentFilter('ALL');
        setStageFilter('READY_OR_SHIPPED');
        setTechFilter('ALL');
        setFeedback(null);
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPIs globales interactivos del taller */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {masterKpis.map((kpi) => (
          <button
            key={kpi.key}
            type="button"
            onClick={kpi.onClick}
            aria-pressed={kpi.active}
            className={`cursor-pointer rounded-2xl border p-4 text-left shadow-kickoff transition ${
              kpi.active
                ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/25'
                : 'border-slate-200 bg-white hover:border-snap-green/70 hover:shadow-kickoff-hover'
            }`}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {kpi.label}
            </p>
            <p className={`mt-1 text-2xl font-black ${kpi.valueClass}`}>{kpi.value}</p>
          </button>
        ))}
      </div>

      {/* Buscador, Escáner y Filtros */}
      <div className="space-y-3 rounded-3xl border-2 border-snap-green bg-snap-green-soft/50 p-4 sm:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQuery.trim()) {
              void handleBarcodeLookup(searchQuery, 'BARCODE_SCANNER');
            }
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-snap-green-dark" />
            <input
              ref={searchInputRef}
              type="text"
              data-barcode-scan-input="true"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={t(
                'Buscar o escanear SFX-..., garantía WAR-..., guía UPS, cliente o técnico...',
                'Search or scan SFX-..., warranty WAR-..., UPS tracking, client, or technician...'
              )}
              className="w-full rounded-2xl border border-snap-green-border bg-white py-3.5 pl-12 pr-10 text-sm text-slate-950 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t('Limpiar búsqueda', 'Clear search')}
                className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-950 px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950"
          >
            <Search className="h-4 w-4" />
            {t('Localizar', 'Locate')}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAssignmentFilter('ALL')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                assignmentFilter === 'ALL'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              {t('Todas', 'All')} ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setAssignmentFilter('IN_TRANSIT_OR_UNASSIGNED')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                assignmentFilter === 'IN_TRANSIT_OR_UNASSIGNED'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {t('Disponibles / En camino', 'Available / In transit')} ({unassignedCount})
            </button>
            <button
              type="button"
              onClick={() => setAssignmentFilter('ASSIGNED')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                assignmentFilter === 'ASSIGNED'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              {t('Reclamadas', 'Claimed')} ({assignedCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-snap-green"
            >
              <option value="ALL">{t('Todos los técnicos', 'All technicians')}</option>
              <option value="UNASSIGNED">{t('Sin técnico asignado', 'Unassigned')}</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.name}
                </option>
              ))}
            </select>

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as OrderStage | 'ALL')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-snap-green"
            >
              <option value="ALL">{t('Todas las etapas', 'All stages')}</option>
              {ORDER_STAGES.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.stepNumber}. {locale === 'en' ? st.shortLabelEn : st.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-bold ${
              feedback.type === 'success'
                ? 'bg-white text-snap-green-deep ring-1 ring-snap-green-border'
                : 'bg-red-50 text-red-700 ring-1 ring-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Panel Maestro-Detalle de Órdenes Globales */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Lista izquierda */}
        <div className="space-y-3 lg:col-span-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            {t('Apartado Global de Órdenes', 'Global Workshop Orders')} ({filteredOrders.length})
          </p>

          {loading ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              {t('Cargando órdenes del taller...', 'Loading workshop orders...')}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
              <Package className="mx-auto mb-2 h-7 w-7 text-slate-400" />
              {t(
                'No hay órdenes que coincidan con los filtros actuales.',
                'No orders match the current filters.'
              )}
            </div>
          ) : (
            <div className="max-h-[760px] space-y-2.5 overflow-y-auto pr-1">
              {filteredOrders.map((item) => {
                const active = selectedOrder?.orderNumber === item.orderNumber;
                const itemProgress = getStageProgress(item.currentStage, item.fulfillmentMethod);
                const stageDef = itemProgress.stageDef;
                const isInTransit =
                  item.currentStage === 'ORDER_CREATED' ||
                  item.currentStage === 'IN_TRANSIT_RECEIVED';
                return (
                  <div
                    key={item.orderNumber}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setLookedUpArchivedOrder(null);
                      setSelectedOrderNumber(item.orderNumber);
                      setFeedback(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLookedUpArchivedOrder(null);
                        setSelectedOrderNumber(item.orderNumber);
                        setFeedback(null);
                      }
                    }}
                    className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-slate-950">
                        {item.orderNumber}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-snap-green-dark ring-1 ring-slate-200">
                        {t('Etapa', 'Stage')} {itemProgress.stepNumber}/{itemProgress.total}
                      </span>
                    </div>

                    <p className="mt-1 text-sm font-extrabold text-slate-950">
                      {item.device.brand} {item.device.model}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.customerName} ·{' '}
                      {locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel}
                    </p>

                    <div className="mt-2.5 flex items-end justify-between gap-2">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.evaluationStatus === 'PENDING_EVALUATION' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <ClipboardList className="h-3 w-3" />
                              {t('Evaluación Pendiente', 'Pending Evaluation')}
                            </span>
                          )}
                          {item.evaluationStatus === 'EVALUATION_APPROVED' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[10px] font-extrabold text-snap-green-deep">
                              <Clock className="h-3 w-3" />
                              {t('Esperando Oferta Cliente', 'Awaiting Client Decision')}
                            </span>
                          )}
                          {item.localPickup?.status === 'AWAITING_TECH_QUOTE' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <DollarSign className="h-3 w-3" />
                              {t('Tarifa Local Pendiente', 'Local Pickup Fee Needed')}
                            </span>
                          )}
                          {item.orderKind === 'RECURRING_MAINTENANCE' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <RefreshCw className="h-3 w-3" />
                              {t('Mantenimiento Recurrente', 'Recurring Maintenance')}
                            </span>
                          )}
                          {item.assignedTechnicianName ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[11px] font-bold text-snap-green-deep">
                              <UserCheck className="h-3 w-3" />
                              {t('Reclamada:', 'Claimed:')} {item.assignedTechnicianName}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              <Clock className="h-3 w-3" />
                              {t('Disponible', 'Available')}
                            </span>
                          )}

                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              item.fulfillmentMethod === 'UPS_SHIPPING' &&
                              item.upsDispatch?.trackingNumber
                                ? 'bg-snap-green-soft text-snap-green-deep'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Truck className="h-3 w-3 text-snap-green-dark" />
                            {item.fulfillmentMethod === 'UPS_SHIPPING'
                              ? item.upsDispatch?.trackingNumber
                                ? t('UPS · Enviado', 'UPS · Shipped')
                                : isInTransit
                                  ? t('Envío UPS · Pendiente', 'UPS · Pending')
                                  : t('Envío UPS', 'UPS Shipping')
                              : item.fulfillmentMethod === 'LOCAL_PICKUP'
                                ? t('Retiro Local', 'Local Pickup')
                                : t('Visita en Taller', 'Workshop Visit')}
                          </span>
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="flex flex-wrap items-center gap-1"
                        >
                          <button
                            type="button"
                            onClick={() => setPinModal({ order: item, mode: 'edit' })}
                            title={t(
                              'Modificar orden (requiere PIN Admin Máster)',
                              'Edit order (requires Master Admin PIN)'
                            )}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                          >
                            <Pencil className="h-3 w-3" />
                            {t('Modificar', 'Edit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPinModal({ order: item, mode: 'archive' })}
                            title={t(
                              'Archivar orden (requiere PIN Admin Máster)',
                              'Archive order (requires Master Admin PIN)'
                            )}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:border-slate-900"
                          >
                            <Archive className="h-3 w-3" />
                            {t('Archivar', 'Archive')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPinModal({ order: item, mode: 'delete' })}
                            title={t(
                              'Eliminar orden (requiere PIN Admin Máster)',
                              'Delete order (requires Master Admin PIN)'
                            )}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                          >
                            <Trash2 className="h-3 w-3" />
                            {t('Eliminar', 'Delete')}
                          </button>
                        </div>
                      </div>

                      {!item.assignedTechnicianId && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="shrink-0"
                        >
                          <button
                            type="button"
                            disabled={claimingOrderNum === item.orderNumber}
                            onClick={() => void handleClaimOrder(item)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                          >
                            <Hand className="h-3.5 w-3.5" />
                            {claimingOrderNum === item.orderNumber
                              ? t('Reclamando...', 'Claiming...')
                              : t('Reclamar', 'Claim')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Detalle derecho: Asignación + Gestión completa + Estados */}
        <div className="lg:col-span-7">
          {!selectedOrder ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center text-sm text-slate-500">
              <ClipboardList className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              {t(
                'Selecciona una orden de la lista global para gestionarla o asignarla a un técnico.',
                'Select an order from the global list to manage or assign it to a technician.'
              )}
            </div>
          ) : (
            <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff">
              {selectedOrder.archived && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-snap-green-border bg-snap-green-soft/60 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 font-extrabold text-snap-green-deep">
                    <PackageCheck className="h-4 w-4 shrink-0" />
                    <span>
                      {selectedOrder.deliveryConfirmation?.confirmed
                        ? t(
                            `Orden Recibida y Archivada · Confirmada por ${selectedOrder.deliveryConfirmation.confirmedByName || selectedOrder.customerName}`,
                            `Received & Archived Order · Confirmed by ${selectedOrder.deliveryConfirmation.confirmedByName || selectedOrder.customerName}`
                          )
                        : t(
                            'Orden Archivada · Consulta completa por número / código de barras',
                            'Archived Order · Full lookup via order number / barcode'
                          )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLookedUpArchivedOrder(null);
                      setSearchQuery('');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-slate-900"
                  >
                    {t('Cerrar consulta', 'Close lookup')}
                  </button>
                </div>
              )}

              {/* Encabezado de orden */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                      {selectedOrder.orderNumber}
                    </span>
                    {selectedOrder.orderKind === 'RECURRING_MAINTENANCE' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t('Mantenimiento Recurrente', 'Recurring Maintenance')}
                        {selectedOrder.parentOrderNumber
                          ? ` · ${selectedOrder.parentOrderNumber}`
                          : ''}
                      </span>
                    )}
                    <span className="rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
                      {getCategoryLabel(selectedOrder.device.category, locale)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        selectedOrder.fulfillmentMethod === 'UPS_SHIPPING' &&
                        selectedOrder.upsDispatch?.trackingNumber
                          ? 'bg-snap-green-soft text-snap-green-deep'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5 text-snap-green-dark" />
                      {selectedOrder.fulfillmentMethod === 'UPS_SHIPPING'
                        ? selectedOrder.upsDispatch?.trackingNumber
                          ? t('Paquete Enviado · UPS', 'Package Shipped · UPS')
                          : t('Envío UPS · Pendiente de envío', 'UPS Shipping · Pending drop-off')
                        : selectedOrder.fulfillmentMethod === 'LOCAL_PICKUP'
                          ? t('Retiro y Entrega Local', 'Local Pickup & Delivery')
                          : t('Visita en el Taller', 'Workshop Visit')}
                    </span>
                    {(selectedOrder.upsDispatch?.trackingNumber ||
                      selectedOrder.shippingLabel?.upsTrackingNumber) && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700">
                        UPS:{' '}
                        {selectedOrder.upsDispatch?.trackingNumber ||
                          selectedOrder.shippingLabel?.upsTrackingNumber}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-2xl font-black text-slate-950">
                    {selectedOrder.device.brand} {selectedOrder.device.model}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('Cliente:', 'Client:')} {selectedOrder.customerName} (
                    {selectedOrder.customerEmail}
                    {selectedOrder.customerPhone ? ` · ${selectedOrder.customerPhone}` : ''})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPinModal({ order: selectedOrder, mode: 'edit' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-snap-green"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t('Modificar', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPinModal({ order: selectedOrder, mode: 'archive' })
                    }
                    title={t(
                      'Archivar orden (requiere PIN Admin Máster)',
                      'Archive order (requires Master Admin PIN)'
                    )}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-slate-900"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    {t('Archivar', 'Archive')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPinModal({ order: selectedOrder, mode: 'delete' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('Eliminar', 'Delete')}
                  </button>
                  <Link
                    href={`/track/${encodeURIComponent(selectedOrder.orderNumber)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-slate-900"
                  >
                    {t('Vista Cliente', 'Client View')}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {/* 1. Asignar a un técnico específico */}
              <form
                onSubmit={handleAssignTechnician}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        {t(
                          'Estado: Disponible / Reclamada · Asignar Técnico',
                          'Status: Available / Claimed · Assign Technician'
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {t(
                          'Asigna a un técnico específico o desasigna en 1 clic para devolverla a Disponible.',
                          'Assign a specific technician or unassign in 1 click to return it to Available.'
                        )}
                      </p>
                    </div>
                  </div>
                  {selectedOrder.assignedTechnicianName ? (
                    <span className="rounded-full bg-snap-green-soft px-3 py-1 text-xs font-extrabold text-snap-green-deep">
                      {t('Reclamada:', 'Claimed:')} {selectedOrder.assignedTechnicianName}
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-800">
                      {t('Disponible', 'Available')}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <select
                    value={selectedTechId}
                    onChange={(e) => setSelectedTechId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
                  >
                    <option value="">
                      {t('— Disponible (sin técnico asignado) —', '— Available (unassigned) —')}
                    </option>
                    {technicians.map((tech) => {
                      const suspended = tech.isActive === false;
                      return (
                        <option key={tech.id} value={tech.id} disabled={suspended}>
                          {tech.name}
                          {tech.specialty ? ` · ${tech.specialty}` : ''}
                          {suspended ? ` (${t('Suspendido', 'Suspended')})` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="submit"
                    disabled={assigning}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-60"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {assigning
                      ? t('Guardando...', 'Saving...')
                      : t('Asignar', 'Assign')}
                  </button>
                  {selectedOrder.assignedTechnicianId && (
                    <button
                      type="button"
                      disabled={assigning}
                      onClick={() => void submitAssignment(null)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-extrabold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-60"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      {t('Desasignar', 'Unassign')}
                    </button>
                  )}
                </div>
              </form>

              {/* 1A. Control de Retiro y Entrega Local (Direcciones y Tarifa) */}
              <LocalPickupTechnicianControl
                order={selectedOrder}
                workshopAddress={workshopAddress}
                onOrderUpdated={(updated, message) => {
                  replaceOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              {/* 1B. Constructor de Diagnóstico Técnico y Precio Final */}
              <TechnicianDiagnosticBuilder
                order={selectedOrder}
                onOrderUpdated={(updated, message) => {
                  replaceOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              {/* 2. Etapa actual + avance secuencial (solo cuando evaluación y entrega fueron confirmadas) */}
              {isSelectedReadyForWorkshopStages ? (
                <>
                  <div className="rounded-2xl border border-snap-green bg-slate-50 p-4">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                          {t('Etapa Actual', 'Current Stage')} (
                          {selectedStageProgress?.stepNumber ?? 1}/{selectedStageProgress?.total ?? 6})
                        </p>
                        <p className="text-base font-extrabold text-slate-950">
                          {locale === 'en'
                            ? (selectedStageProgress?.stageDef.labelEn ?? '')
                            : (selectedStageProgress?.stageDef.label ?? '')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!selectedOrder.deliveryConfirmation?.confirmed &&
                          (canUndoLocalPickupReturn || prevStageKey) && (
                            <button
                              type="button"
                              disabled={updatingStage}
                              title={
                                canUndoLocalPickupReturn
                                  ? t(
                                      'Volver a 2.1 Ida a recoger',
                                      'Return to 2.1 Outbound pickup'
                                    )
                                  : prevStageDef
                                    ? `${t('Volver a Etapa', 'Return to Stage')} ${prevStageDef.stepNumber}: ${locale === 'en' ? prevStageDef.labelEn : prevStageDef.label}`
                                    : undefined
                              }
                              onClick={async () => {
                                if (canUndoLocalPickupReturn) {
                                  setUpdatingStage(true);
                                  setFeedback(null);
                                  try {
                                    const res = await apiFetch<{
                                      order: RepairOrder;
                                      message: string;
                                    }>(
                                      `/api/orders/${encodeURIComponent(selectedOrder.orderNumber)}/local-pickup`,
                                      {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          action: 'TECHNICIAN_UNDO_DEVICE_PICKED_UP',
                                        }),
                                      }
                                    );
                                    replaceOrder(res.order);
                                    setFeedback({ type: 'success', text: res.message });
                                  } catch (err) {
                                    setFeedback({
                                      type: 'error',
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : t(
                                              'No se pudo regresar al paso anterior.',
                                              'Could not return to previous step.'
                                            ),
                                    });
                                  } finally {
                                    setUpdatingStage(false);
                                  }
                                } else if (prevStageKey) {
                                  void handleUpdateStage(prevStageKey, 'MANUAL', true);
                                }
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-xs font-extrabold text-slate-800 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-50"
                            >
                              <ArrowLeft className="h-4 w-4 shrink-0" />
                              <span>{t('Paso anterior', 'Previous Step')}</span>
                            </button>
                          )}

                        {selectedOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
                        selectedOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
                        selectedOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' &&
                        !selectedOrder.localPickup?.devicePickedUp ? (
                          <button
                            type="button"
                            disabled={updatingStage}
                            onClick={async () => {
                              setUpdatingStage(true);
                              setFeedback(null);
                              try {
                                const res = await apiFetch<{
                                  order: RepairOrder;
                                  message: string;
                                }>(
                                  `/api/orders/${encodeURIComponent(selectedOrder.orderNumber)}/local-pickup`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      action: 'TECHNICIAN_DEVICE_PICKED_UP',
                                    }),
                                  }
                                );
                                replaceOrder(res.order);
                                setFeedback({ type: 'success', text: res.message });
                              } catch (err) {
                                setFeedback({
                                  type: 'error',
                                  text:
                                    err instanceof Error
                                      ? err.message
                                      : t(
                                          'No se pudo confirmar la recolección.',
                                          'Could not confirm device pickup.'
                                        ),
                                });
                              } finally {
                                setUpdatingStage(false);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                          >
                            <span>
                              {t(
                                'Confirmar Dispositivo Recogido · Regresar al Taller',
                                'Confirm Device Picked Up · Return to Workshop'
                              )}
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0" />
                          </button>
                        ) : nextStageKey && nextStageDef ? (
                          <button
                            type="button"
                            disabled={updatingStage || missingRepairPhotosForNextStage}
                            onClick={() => void handleUpdateStage(nextStageKey, 'MANUAL')}
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                          >
                            {getAdvanceStageButtonLabel(
                              nextStageKey,
                              selectedOrder.fulfillmentMethod,
                              locale
                            )}
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        ) : selectedOrder.deliveryConfirmation?.confirmed ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950">
                            <PackageCheck className="h-4 w-4" />
                            {t('Entregado / Finalizado', 'Delivered / Completed')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              document
                                .getElementById('delivery-payment-panel')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                          >
                            <Receipt className="h-4 w-4" />
                            {t('Cobrar y Emitir Recibo', 'Collect Payment & Receipt')}
                          </button>
                        )}
                      </div>
                    </div>
                    {selectedOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
                      selectedOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
                      selectedOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' && (
                        <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                          {selectedOrder.localPickup.devicePickedUp
                            ? t(
                                'Sub-etapa 2.2 (De regreso al taller): Cuando llegues al taller con el equipo, márcalo en Cola de Reparación (Etapa 3).',
                                'Sub-stage 2.2 (Returning to workshop): Once you arrive at the workshop with the device, move it to Repair Queue (Stage 3).'
                              )
                            : t(
                                'Sub-etapa 2.1 (Ida a recoger): Al recoger el dispositivo en el domicilio del cliente, confirma arriba para activar el viaje de regreso al taller.',
                                'Sub-stage 2.1 (Outbound pickup): Once you collect the device at the client address, confirm above to activate the return trip to the workshop.'
                              )}
                        </p>
                      )}
                    {missingRepairPhotosForNextStage && (
                      <p className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
                        {t(
                          'Requisito obligatorio: Sube ambas fotografías ("Cómo se recibe" y "Cómo se entrega") abajo para poder avanzar a Reparación completada / Prueba de calidad.',
                          'Required step: Upload both photos ("How It Was Received" and "How It Is Delivered") below before advancing to Repair Completed / Quality Testing.'
                        )}
                      </p>
                    )}
                    {selectedOrder.currentStage === 'TECHNICAL_DIAGNOSIS' && (
                      <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                        {t(
                          'Orden en la cola de reparación (en espera de reparación). Permanecerá en este estado hasta que la pases a "Estamos trabajando en su dispositivo".',
                          'Order is in the repair queue (awaiting repair). It will remain in this status until you move it to "We are working on your device".'
                        )}
                      </p>
                    )}
                    {selectedOrder.currentStage === 'READY_OR_SHIPPED' &&
                      !selectedOrder.deliveryConfirmation?.confirmed && (
                        <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                          {t(
                            'Último paso (Entrega / Pago): Recibe el pago (costo del arreglo + costo de viaje + taxes 7%), guarda la versión digital en la base de datos e imprime el recibo con espacio de firma para el cliente.',
                            'Final step (Delivery / Payment): Collect payment (repair cost + travel fee + 7% tax), save the digital copy to the database, and print the client receipt with the delivery signature line.'
                          )}
                        </p>
                      )}
                  </div>

                  {/* Paso Final: Entrega / Pago (Arreglo + Viaje + Taxes 7% + Firma + Recibo Digital e Imprimible) */}
                  {selectedOrder.currentStage === 'READY_OR_SHIPPED' && (
                    <DeliveryPaymentTechnicianControl
                      order={selectedOrder}
                      workshopAddress={workshopAddress}
                      onOrderFinalized={handleOrderDeliveryFinalized}
                    />
                  )}

                  {/* 3. Si ya finalizó: Resumen Técnico de la Reparación (opcional). Si sigue activa: notas y bitácora */}
                  {selectedOrder.deliveryConfirmation?.confirmed ? (
                    <FinalRepairSummaryControl
                      order={selectedOrder}
                      onOrderUpdated={(updated, message) => {
                        replaceOrder(updated);
                        if (message) {
                          setFeedback({ type: 'success', text: message });
                        }
                      }}
                    />
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t(
                            'Nota para el historial de etapa (opcional)',
                            'Stage history note (optional)'
                          )}
                        </label>
                        <input
                          type="text"
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder={t(
                            'Ej. Equipo ingresado al taller, en espera de reparación...',
                            'e.g. Device checked in at workshop, awaiting repair...'
                          )}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t('Cotización Final Confirmada (USD)', 'Confirmed Final Quote (USD)')}
                        </label>
                        <div className="relative">
                          <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="number"
                            min={1}
                            value={finalPriceInput}
                            onChange={(e) => setFinalPriceInput(e.target.value)}
                            placeholder={`${selectedOrder.quote.minPriceUsd} - ${selectedOrder.quote.maxPriceUsd}`}
                            className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-snap-green"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t(
                            'Bitácora Técnica / Observaciones de Reparación',
                            'Technical Log / Repair Notes'
                          )}
                        </label>
                        <textarea
                          rows={2}
                          value={techNotesInput}
                          onChange={(e) => setTechNotesInput(e.target.value)}
                          placeholder={t(
                            'Diagnóstico detallado, piezas solicitadas, notas para el técnico...',
                            'Detailed diagnosis, parts ordered, notes for the technician...'
                          )}
                          className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green"
                        />
                      </div>
                    </div>
                  )}
                  {/* Fotos del Antes y Después (disponible desde "Estamos trabajando en su dispositivo") */}
                  {(selectedOrder.currentStage === 'AWAITING_APPROVAL' ||
                    selectedOrder.currentStage === 'REPAIR_COMPLETED_QA' ||
                    selectedOrder.currentStage === 'READY_OR_SHIPPED') && (
                    <RepairPhotosTechnicianControl
                      order={selectedOrder}
                      onOrderUpdated={(updated, message) => {
                        replaceOrder(updated);
                        if (message) {
                          setFeedback({ type: 'success', text: message });
                        }
                      }}
                    />
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  {selectedOrder.evaluationStatus === 'PENDING_EVALUATION'
                    ? t(
                        'Completa y aprueba la evaluación técnica arriba. El avance de etapas del taller se habilitará cuando el cliente acepte el precio y confirme su método de entrega.',
                        'Complete and approve the technical evaluation above. Workshop stage progression unlocks once the client accepts the price and confirms their delivery method.'
                      )
                    : selectedOrder.evaluationStatus === 'EVALUATION_APPROVED'
                      ? t(
                          'Evaluación enviada. Esperando que el cliente acepte el precio final y seleccione su método de entrega.',
                          'Evaluation sent. Waiting for the client to accept the final price and select their delivery method.'
                        )
                      : selectedOrder.evaluationStatus === 'CLIENT_ACCEPTED'
                        ? t(
                            'El cliente aceptó el precio de reparación. Esperando confirmación del método de entrega / tarifa de recogida local para habilitar las etapas del taller.',
                            'Client accepted the repair price. Waiting for delivery method / local pickup fee agreement to unlock workshop stages.'
                          )
                        : t(
                            'El cliente rechazó la oferta de reparación.',
                            'The client declined the repair offer.'
                          )}
                </div>
              )}

              {/* 5. Garantía Asignada y Recibo de Pago (Admin Máster · solo al cerrar entrega / pago) */}
              {canMasterAdminConfigureWarrantyAndReceipt(selectedOrder) ? (
                <>
                  <form
                    onSubmit={handleSaveWarrantyAndReceipt}
                    className="space-y-3 rounded-2xl border border-snap-green-border bg-slate-50 p-4"
                  >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        {t(
                          'Garantía Asignada y Recibo de Pago',
                          'Assigned Warranty & Payment Receipt'
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {t(
                          'Define los días de garantía para esta orden. Se mostrará al escanear el código de garantía.',
                          'Set warranty days for this order. Shown automatically when scanning the warranty barcode.'
                        )}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 font-mono text-[11px] font-black text-slate-900 ring-1 ring-snap-green-border">
                    {computeWarrantyState(selectedOrder).warrantyCode}
                  </span>
                </div>

                {/* Presets rápidos de días de garantía */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[0, 30, 60, 90, 180, 365].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setWarrantyDaysInput(String(days))}
                      className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                        Number(warrantyDaysInput) === days
                          ? 'bg-snap-green text-slate-950'
                          : 'border border-slate-200 bg-white text-slate-700 hover:border-snap-green'
                      }`}
                    >
                      {days === 0
                        ? t('Sin garantía', 'No warranty')
                        : `${days} ${t('días', 'days')}`}
                    </button>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      {t('Garantía (días)', 'Warranty (days)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1095}
                      value={warrantyDaysInput}
                      onChange={(e) => setWarrantyDaysInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      {t('Estado del Pago', 'Payment Status')}
                    </label>
                    <select
                      value={paymentStatusInput}
                      onChange={(e) =>
                        setPaymentStatusInput(e.target.value as 'PENDING' | 'PAID')
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
                    >
                      <option value="PENDING">{t('Pendiente de pago', 'Payment pending')}</option>
                      <option value="PAID">{t('Pagado', 'Paid')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      {t('Método de Pago', 'Payment Method')}
                    </label>
                    <input
                      type="text"
                      value={paymentMethodInput}
                      onChange={(e) => setPaymentMethodInput(e.target.value)}
                      placeholder={t('Tarjeta / Efectivo / Zelle', 'Card / Cash / Zelle')}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      {t('Cobertura / Condiciones de Garantía', 'Warranty Coverage / Terms')}
                    </label>
                    <input
                      type="text"
                      value={warrantyTermsInput}
                      onChange={(e) => setWarrantyTermsInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={warrantyActivateNow}
                        onChange={(e) => setWarrantyActivateNow(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      {t('Activar inicio hoy', 'Activate starting today')}
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-red-700">
                      <input
                        type="checkbox"
                        checked={warrantyVoidedInput}
                        onChange={(e) => setWarrantyVoidedInput(e.target.checked)}
                        className="rounded border-red-300"
                      />
                      {t('Anular garantía', 'Void warranty')}
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isOrderWarrantyAndReceiptUnlocked(selectedOrder) && (
                      <button
                        type="button"
                        onClick={() => setShowReceiptAndWarranty((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 transition hover:border-slate-950"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        {showReceiptAndWarranty
                          ? t('Ocultar Recibo y Etiqueta', 'Hide Receipt & Label')
                          : t('Recibo y Etiqueta Garantía', 'Receipt & Warranty Label')}
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingWarranty}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {savingWarranty
                        ? t('Guardando...', 'Saving...')
                        : t('Guardar Garantía y Recibo', 'Save Warranty & Receipt')}
                    </button>
                  </div>
                </div>
              </form>

                  {showReceiptAndWarranty && isOrderWarrantyAndReceiptUnlocked(selectedOrder) && (
                    <div className="border-t border-slate-100 pt-4">
                      <OrderReceiptAndWarranty
                        order={selectedOrder}
                        workshopAddress={workshopAddress}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                  {t(
                    'La Garantía y el Recibo de Pago Final solo se habilitan cuando existe pago registrado, garantía establecida o al finalizar la entrega (Entregado / Finalizado).',
                    'Warranty and Final Payment Receipt only unlock once payment is recorded, warranty is established, or delivery is finalized (Delivered / Completed).'
                  )}
                </div>
              )}

              {/* 5B. Aviso de Mantenimiento General (solo disponible cuando el equipo ya llegó al taller) */}
              {hasDeviceReachedWorkshop(selectedOrder) && (
                <MaintenanceAlertControl
                  order={selectedOrder}
                  onOrderUpdated={replaceOrder}
                />
              )}

              {/* 5C. Historial completo y comentarios extras */}
              <OrderHistoryAndCommentsPanel
                order={selectedOrder}
                onOrderUpdated={(updated, message) => {
                  replaceOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              {/* 6. Código de barras de orden (y garantía solo cuando aplica) + Resumen técnico */}
              <div className="space-y-4 border-t border-slate-100 pt-4">
                <div
                  className={`grid gap-4 ${
                    isOrderWarrantyAndReceiptUnlocked(selectedOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <BarcodeDisplay
                    value={selectedOrder.barcodeId}
                    label={t('Etiqueta Interna Taller', 'Internal Workshop Tag')}
                    height={48}
                    width={1.7}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(selectedOrder) && (
                    <BarcodeDisplay
                      value={computeWarrantyState(selectedOrder).warrantyCode}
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
                    isOrderWarrantyAndReceiptUnlocked(selectedOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <DataMatrixDisplay
                    value={selectedOrder.barcodeId}
                    label={t('Data Matrix · Taller', 'Data Matrix · Workshop')}
                    size={84}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(selectedOrder) && (
                    <DataMatrixDisplay
                      value={computeWarrantyState(selectedOrder).warrantyCode}
                      label={t('Data Matrix · Garantía', 'Data Matrix · Warranty')}
                      size={84}
                      compact
                      showPrint
                    />
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <p className="font-extrabold text-slate-900">
                    {t('Pre-diagnóstico inicial:', 'Initial pre-diagnosis:')}
                  </p>
                  <p className="mt-1 text-slate-600">
                    {selectedOrder.diagnostic.suspectedFault}
                  </p>
                  <p className="mt-2 font-bold text-slate-800">
                    {t('Síntoma del cliente:', 'Client symptom:')}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {selectedOrder.device.issueDescription}
                  </p>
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
          replaceOrder(updated);
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${updated.orderNumber} modificada correctamente con PIN de Admin Máster.`,
              `Order ${updated.orderNumber} updated successfully with Master Admin PIN.`
            ),
          });
        }}
        onOrderArchived={(archivedOrder) => {
          removeOrder(archivedOrder.orderNumber);
          onOrderArchived?.(archivedOrder);
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${archivedOrder.orderNumber} archivada con PIN de Admin Máster. Se movió a la sección Archivadas (sigue visible para el cliente).`,
              `Order ${archivedOrder.orderNumber} archived with Master Admin PIN. Moved to the Archived section (remains visible to the client).`
            ),
          });
        }}
        onOrderDeleted={(orderNumber) => {
          removeOrder(orderNumber);
          onOrderDeleted?.(orderNumber);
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

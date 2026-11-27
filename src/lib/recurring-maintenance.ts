import crypto from 'crypto';
import type { SnapFixRepository } from '@/lib/db';
import {
  DEFAULT_MAINTENANCE_INTERVAL_DAYS,
  addDaysToDateInput,
  diffDaysFromToday,
} from '@/lib/maintenance';
import {
  generateReceiptNumber,
  generateWarrantyCode,
} from '@/lib/order-key';
import {
  createUpsPrepaidLabel,
  formatWorkshopCityStateZip,
} from '@/lib/ups';
import {
  DEFAULT_WARRANTY_DAYS,
  DEFAULT_WARRANTY_TERMS,
} from '@/lib/warranty';
import type {
  FulfillmentMethod,
  RepairOrder,
  UserRole,
  WorkshopAddress,
} from '@/types/snapfix';

/**
 * Construye una orden completa de mantenimiento recurrente reutilizando toda la
 * información existente del dispositivo y cliente, dejándola DISPONIBLE en la
 * cola global del taller para que cualquier técnico la reclame, y con una nueva
 * asignación de mantenimiento para el siguiente ciclo según el tiempo definido
 * por el técnico desde la primera vez.
 */
export function buildRecurringMaintenanceOrder(params: {
  sourceOrder: RepairOrder;
  orderNumber: string;
  workshopAddress: WorkshopAddress;
  now: string;
  fulfillmentMethod?: FulfillmentMethod;
  preferredDate?: string;
  preferredTimeSlot?: string;
  clientNotes?: string;
  appointmentId?: string;
  recurringEnabled?: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}): RepairOrder {
  const { sourceOrder, orderNumber, workshopAddress, now } = params;
  const barcodeId = orderNumber;
  const fulfillmentMethod = params.fulfillmentMethod ?? sourceOrder.fulfillmentMethod;
  const shippingLabel =
    fulfillmentMethod === 'UPS_SHIPPING'
      ? createUpsPrepaidLabel({
          orderNumber,
          barcodeId,
          customerName: sourceOrder.customerName,
          category: sourceOrder.device.category,
          shippingAddress: sourceOrder.shippingAddress,
          workshopAddress,
        })
      : undefined;

  const originalIntervalDays =
    sourceOrder.maintenanceAlert?.originalIntervalDays ??
    sourceOrder.maintenanceAlert?.intervalDays ??
    DEFAULT_MAINTENANCE_INTERVAL_DAYS;
  const nextRecurringEnabled =
    params.recurringEnabled ?? Boolean(sourceOrder.maintenanceAlert?.recurringEnabled);

  let baseDate = new Date(now);
  if (params.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(params.preferredDate)) {
    const [y, m, d] = params.preferredDate.split('-').map(Number);
    const parsed = new Date(y, (m || 1) - 1, d || 1);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > baseDate.getTime()) {
      baseDate = parsed;
    }
  }

  // Programa la nueva asignación de mantenimiento en el siguiente ciclo
  // conservando exactamente el tiempo original que definió el técnico.
  const nextOffsetDays = originalIntervalDays > 0 ? originalIntervalDays : 1;
  const nextScheduledFor = addDaysToDateInput(nextOffsetDays, baseDate);

  const issueParts = [
    params.preferredDate
      ? `Mantenimiento general recurrente agendado para el ${params.preferredDate}${params.preferredTimeSlot ? ` (${params.preferredTimeSlot})` : ''}.`
      : `Orden recurrente de mantenimiento general activada automáticamente según el ciclo definido por el técnico (${originalIntervalDays} días).`,
    params.clientNotes?.trim() ? `Notas del cliente: ${params.clientNotes.trim()}.` : '',
    sourceOrder.maintenanceAlert?.notes?.trim()
      ? `Recomendación técnica previa: ${sourceOrder.maintenanceAlert.notes.trim()}.`
      : '',
    `Historial del dispositivo (Orden origen ${sourceOrder.orderNumber}): ${sourceOrder.device.issueDescription}`,
  ].filter(Boolean);

  const summaryParts = [
    `Orden recurrente de mantenimiento general vinculada a ${sourceOrder.orderNumber}.`,
    `Servicio previo registrado: ${sourceOrder.diagnostic.suspectedFault}.`,
    sourceOrder.maintenanceAlert?.notes?.trim()
      ? `Recomendación técnica: ${sourceOrder.maintenanceAlert.notes.trim()}.`
      : '',
    params.preferredDate
      ? `Cita del cliente: ${params.preferredDate}${params.preferredTimeSlot ? ` (${params.preferredTimeSlot})` : ''}.`
      : '',
  ].filter(Boolean);

  const minPriceUsd = 49;
  const maxPriceUsd = 89;

  return {
    orderNumber,
    barcodeId,
    orderKind: 'RECURRING_MAINTENANCE',
    parentOrderNumber: sourceOrder.orderNumber,
    maintenanceAppointmentId: params.appointmentId,
    userId: sourceOrder.userId,
    customerName: sourceOrder.customerName,
    customerEmail: sourceOrder.customerEmail,
    customerPhone: sourceOrder.customerPhone,
    fulfillmentMethod,
    currentStage: 'ORDER_CREATED',
    claimStatus: 'AVAILABLE',
    shippingAddress: sourceOrder.shippingAddress,
    device: {
      category: sourceOrder.device.category,
      brand: sourceOrder.device.brand,
      model: sourceOrder.device.model,
      serialNumber: sourceOrder.device.serialNumber,
      issueDescription: issueParts.join(' '),
      photoDataUrls: [...(sourceOrder.device.photoDataUrls || [])],
    },
    diagnostic: {
      aiProvider: sourceOrder.diagnostic.aiProvider || 'UniversSolder-Workshop',
      isDemoFallback: false,
      suspectedFault: `Mantenimiento general recurrente — ${sourceOrder.device.brand} ${sourceOrder.device.model}`,
      severity: 'LOW',
      confidenceScore: 100,
      requiredParts: [
        'Limpieza interna preventiva',
        'Pasta térmica / inspección general',
      ],
      technicalSummary: summaryParts.join(' '),
      microsolderingLikely: false,
      minPriceUsd,
      maxPriceUsd,
      estimatedDays: '1–2 días hábiles',
      technicianNotes:
        sourceOrder.maintenanceAlert?.notes?.trim() ||
        sourceOrder.diagnostic.technicianNotes,
    },
    quote: {
      minPriceUsd,
      maxPriceUsd,
      estimatedDays: '1–2 días hábiles',
      status: 'ESTIMATED',
    },
    shippingLabel,
    warranty: {
      warrantyCode: generateWarrantyCode(orderNumber),
      durationDays: DEFAULT_WARRANTY_DAYS,
      terms: DEFAULT_WARRANTY_TERMS,
      voided: false,
      updatedAt: now,
    },
    paymentReceipt: {
      receiptNumber: generateReceiptNumber(orderNumber),
      amountUsd: Math.round((minPriceUsd + maxPriceUsd) / 2),
      status: 'PENDING',
      paymentMethod: 'Pendiente de confirmación',
      issuedAt: now,
    },
    maintenanceAlert: {
      enabled: true,
      intervalDays: originalIntervalDays,
      originalIntervalDays,
      scheduledFor: nextScheduledFor,
      notes: sourceOrder.maintenanceAlert?.notes,
      recurringEnabled: nextRecurringEnabled,
      recurringActivatedAt: nextRecurringEnabled ? now : undefined,
      setById: sourceOrder.maintenanceAlert?.setById,
      setByName: sourceOrder.maintenanceAlert?.setByName || params.actorName,
      setAt: now,
      updatedAt: now,
      emailSentCount: 0,
    },
    archived: false,
    statusHistory: [
      {
        id: `evt_${crypto.randomBytes(6).toString('hex')}`,
        orderNumber,
        barcodeId,
        stage: 'ORDER_CREATED',
        note: shippingLabel
          ? `Orden recurrente de mantenimiento creada desde ${sourceOrder.orderNumber} con etiqueta UPS (${shippingLabel.upsTrackingNumber}) y nueva asignación de mantenimiento para el ${nextScheduledFor}.`
          : `Orden recurrente de mantenimiento creada desde ${sourceOrder.orderNumber} (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}). Disponible en cola global del taller con nueva asignación de mantenimiento para el ${nextScheduledFor}.`,
        actorId: params.actorId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        scannedVia: 'SYSTEM',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

const syncGlobal = globalThis as unknown as {
  __snapfixRecurringSync?: {
    activePromise: Promise<RepairOrder[]> | null;
    lastSyncAt: number;
  };
};

function getSyncState() {
  if (!syncGlobal.__snapfixRecurringSync) {
    syncGlobal.__snapfixRecurringSync = {
      activePromise: null,
      lastSyncAt: 0,
    };
  }
  return syncGlobal.__snapfixRecurringSync;
}

/**
 * Revisa de forma idempotente las órdenes que tienen mantenimiento recurrente
 * activado y cuya fecha programada ya se cumplió. Reutiliza órdenes ya cargadas
 * cuando se proveen (`preloadedOrders`) para evitar consultas duplicadas a Firestore.
 */
export async function syncDueRecurringMaintenanceOrders(
  repo: SnapFixRepository,
  options: { force?: boolean; userId?: string; preloadedOrders?: RepairOrder[] } = {}
): Promise<RepairOrder[]> {
  const state = getSyncState();
  const nowMs = Date.now();
  if (!options.force && nowMs - state.lastSyncAt < 60_000) {
    return [];
  }
  if (state.activePromise && !options.force) {
    return state.activePromise;
  }

  const run = async (): Promise<RepairOrder[]> => {
    try {
      const orders =
        options.preloadedOrders ??
        (await repo.listOrders({
          userId: options.userId,
          archivedMode: 'INCLUDE_ALL',
        }));

      const dueOrders = orders.filter((order) => {
        const alert = order.maintenanceAlert;
        if (!alert || !alert.enabled || !alert.recurringEnabled) return false;
        if (alert.completedAt || alert.spawnedOrderNumber || alert.appointmentId) return false;
        return diffDaysFromToday(alert.scheduledFor) <= 0;
      });

      const createdOrders: RepairOrder[] = [];
      for (const order of dueOrders) {
        const spawned = await repo.spawnRecurringMaintenanceOrder({
          sourceOrderKey: order.orderNumber,
          recurringEnabled: true,
          actorId: order.userId,
          actorName: order.customerName,
          actorRole: 'CLIENT',
        });
        if (spawned) {
          createdOrders.push(spawned);
        }
      }

      state.lastSyncAt = Date.now();
      return createdOrders;
    } catch (error) {
      console.error('[syncDueRecurringMaintenanceOrders]', error);
      return [];
    } finally {
      state.activePromise = null;
    }
  };

  state.activePromise = run();
  return state.activePromise;
}

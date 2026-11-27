import { generateReceiptNumber, generateWarrantyCode } from '@/lib/order-key';
import type {
  PaymentReceiptInfo,
  RepairOrder,
  WarrantyInfo,
  WarrantyStatus,
} from '@/types/snapfix';

export const DEFAULT_WARRANTY_DAYS = 90;
export const SALES_TAX_RATE = 0.07;

export function roundUsd(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatUsd(value: number): string {
  return roundUsd(value).toFixed(2);
}

export interface OrderPaymentBreakdown {
  repairCostUsd: number;
  travelFeeUsd: number;
  subtotalUsd: number;
  taxRate: number;
  taxAmountUsd: number;
  totalUsd: number;
}

export function calculateOrderPaymentBreakdown(
  order: RepairOrder,
  overrides?: {
    repairCostUsd?: number;
    travelFeeUsd?: number;
    taxRate?: number;
  }
): OrderPaymentBreakdown {
  const existing = order.paymentReceipt;
  const baseRepair =
    typeof overrides?.repairCostUsd === 'number' && Number.isFinite(overrides.repairCostUsd)
      ? Math.max(0, overrides.repairCostUsd)
      : typeof existing?.repairCostUsd === 'number' && Number.isFinite(existing.repairCostUsd)
        ? Math.max(0, existing.repairCostUsd)
        : Math.max(
            0,
            order.quote.finalPriceUsd ??
              Math.round((order.quote.minPriceUsd + order.quote.maxPriceUsd) / 2)
          );

  const defaultTravel =
    order.fulfillmentMethod === 'LOCAL_PICKUP' && typeof order.localPickup?.feeUsd === 'number'
      ? Math.max(0, order.localPickup.feeUsd)
      : 0;

  const baseTravel =
    typeof overrides?.travelFeeUsd === 'number' && Number.isFinite(overrides.travelFeeUsd)
      ? Math.max(0, overrides.travelFeeUsd)
      : typeof existing?.travelFeeUsd === 'number' && Number.isFinite(existing.travelFeeUsd)
        ? Math.max(0, existing.travelFeeUsd)
        : defaultTravel;

  const taxRate =
    typeof overrides?.taxRate === 'number' && Number.isFinite(overrides.taxRate)
      ? Math.max(0, overrides.taxRate)
      : typeof existing?.taxRate === 'number' && Number.isFinite(existing.taxRate)
        ? Math.max(0, existing.taxRate)
        : SALES_TAX_RATE;

  const repairCostUsd = roundUsd(baseRepair);
  const travelFeeUsd = roundUsd(baseTravel);
  const subtotalUsd = roundUsd(repairCostUsd + travelFeeUsd);
  const taxAmountUsd = roundUsd(subtotalUsd * taxRate);
  const totalUsd = roundUsd(subtotalUsd + taxAmountUsd);

  return {
    repairCostUsd,
    travelFeeUsd,
    subtotalUsd,
    taxRate,
    taxAmountUsd,
    totalUsd,
  };
}
export const DEFAULT_WARRANTY_TERMS =
  'Cobertura en mano de obra y repuesto instalado ante defectos de reparación. No cubre golpes posteriores, humedad ni intervención de terceros.';
export const DEFAULT_WARRANTY_TERMS_EN =
  'Covers labor and installed replacement part against repair defects. Excludes subsequent physical impact, liquid damage, or third-party tampering.';

export const DEFAULT_PAYMENT_METHOD_ES = 'Tarjeta / Efectivo en Taller';
export const DEFAULT_PAYMENT_METHOD_EN = 'Card / Cash at Workshop';

/**
 * Indica si el equipo ya llegó físicamente al taller (en cola de reparación o etapas posteriores).
 */
export function hasDeviceReachedWorkshop(order: RepairOrder): boolean {
  return (
    order.currentStage !== 'ORDER_CREATED' &&
    order.currentStage !== 'IN_TRANSIT_RECEIVED'
  );
}

/**
 * Devuelve la razón localizada por la que el cliente ya NO puede modificar su método de entrega,
 * o `null` si aún puede cambiarlo libremente:
 * - Recogida Local: permitido mientras el paquete NO haya sido recogido físicamente.
 * - Envío UPS: permitido antes de ingresar/registrar el número de rastreo (paquete enviado).
 * - Visita en el Taller: permitido antes de entregar el paquete en el taller (Etapa 3+).
 */
export function getFulfillmentChangeBlockReason(
  order: RepairOrder,
  locale: 'es' | 'en' = 'es'
): string | null {
  if (order.evaluationStatus === 'PENDING_EVALUATION') {
    return locale === 'en'
      ? 'Your order is still being evaluated by our technicians.'
      : 'Tu orden aún está siendo evaluada por nuestros técnicos.';
  }
  if (order.evaluationStatus === 'CLIENT_REJECTED') {
    return locale === 'en'
      ? 'This offer was declined. Create a new request if you still want to repair the device.'
      : 'Esta oferta fue rechazada. Crea una nueva solicitud si deseas reparar el equipo.';
  }
  if (order.archived || order.deliveryConfirmation?.confirmed) {
    return locale === 'en'
      ? 'This order is already completed or archived and its delivery method can no longer be changed.'
      : 'Esta orden ya fue finalizada o archivada y no permite cambiar el método de entrega.';
  }
  if (hasDeviceReachedWorkshop(order)) {
    return locale === 'en'
      ? 'Your device has already been received at the workshop. The delivery method can no longer be changed.'
      : 'Tu dispositivo ya fue recibido en el taller. Ya no es posible cambiar el método de entrega.';
  }
  if (
    order.fulfillmentMethod === 'LOCAL_PICKUP' &&
    Boolean(order.localPickup?.devicePickedUp)
  ) {
    return locale === 'en'
      ? 'Your package has already been picked up by our technician. The delivery method can no longer be changed.'
      : 'Tu paquete ya fue recogido por nuestro técnico. Ya no es posible cambiar el método de entrega.';
  }
  if (
    order.fulfillmentMethod === 'UPS_SHIPPING' &&
    Boolean(order.upsDispatch?.trackingNumber?.trim())
  ) {
    const tracking = order.upsDispatch!.trackingNumber.trim();
    return locale === 'en'
      ? `UPS tracking number (${tracking}) has already been submitted and your package is marked as shipped. The delivery method can no longer be changed.`
      : `Ya registraste el número de rastreo UPS (${tracking}) y el paquete figura como enviado. Ya no es posible cambiar el método de entrega.`;
  }
  return null;
}

/**
 * Indica si el cliente todavía puede regresar y cambiar su método de entrega.
 */
export function canClientChangeFulfillment(order: RepairOrder): boolean {
  return getFulfillmentChangeBlockReason(order, 'es') === null;
}

/**
 * La garantía y el recibo de pago final NO se muestran en ninguna de las 6 etapas activas
 * mientras no exista pago registrado, garantía establecida/activada por administración o
 * la orden haya sido entregada y finalizada ("Entregado / Finalizado").
 */
export function isOrderWarrantyAndReceiptUnlocked(order: RepairOrder): boolean {
  return (
    Boolean(order.deliveryConfirmation?.confirmed) ||
    order.paymentReceipt?.status === 'PAID' ||
    Boolean(order.warranty?.updatedBy && order.warranty?.startsAt)
  );
}

/**
 * Permite al Admin Máster registrar el pago y establecer los días de garantía al cerrar
 * la orden (en "Listo para entrega" o una vez "Entregado / Finalizado").
 */
export function canMasterAdminConfigureWarrantyAndReceipt(order: RepairOrder): boolean {
  return (
    Boolean(order.deliveryConfirmation?.confirmed) ||
    order.currentStage === 'READY_OR_SHIPPED' ||
    order.paymentReceipt?.status === 'PAID' ||
    Boolean(order.warranty?.updatedBy)
  );
}

export function getLocalizedWarrantyTerms(
  terms: string | undefined,
  locale: 'es' | 'en'
): string {
  const cleaned = terms?.trim() || '';
  if (!cleaned || cleaned === DEFAULT_WARRANTY_TERMS || cleaned === DEFAULT_WARRANTY_TERMS_EN) {
    return locale === 'en' ? DEFAULT_WARRANTY_TERMS_EN : DEFAULT_WARRANTY_TERMS;
  }
  return cleaned;
}

export function getLocalizedPaymentMethod(
  method: string | undefined,
  locale: 'es' | 'en'
): string {
  const cleaned = method?.trim() || '';
  if (
    !cleaned ||
    cleaned === DEFAULT_PAYMENT_METHOD_ES ||
    cleaned === DEFAULT_PAYMENT_METHOD_EN
  ) {
    return locale === 'en' ? DEFAULT_PAYMENT_METHOD_EN : DEFAULT_PAYMENT_METHOD_ES;
  }
  return cleaned;
}

export interface ComputedWarrantyState {
  warrantyCode: string;
  durationDays: number;
  status: WarrantyStatus;
  startsAt?: string;
  expiresAt?: string;
  daysRemaining: number;
  terms: string;
  voided: boolean;
}

export function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(days)));
  return d.toISOString();
}

export function resolveOrderWarranty(order: RepairOrder): WarrantyInfo {
  const existing = order.warranty;
  const durationDays =
    typeof existing?.durationDays === 'number' && existing.durationDays >= 0
      ? Math.round(existing.durationDays)
      : DEFAULT_WARRANTY_DAYS;
  const warrantyCode = existing?.warrantyCode || generateWarrantyCode(order.orderNumber);

  // Solo activar startsAt por respaldo cuando la entrega ya fue confirmada (Entregado / Finalizado)
  let startsAt = existing?.startsAt;
  let expiresAt = existing?.expiresAt;
  if (!startsAt && order.deliveryConfirmation?.confirmed && durationDays > 0) {
    startsAt = order.deliveryConfirmation.confirmedAt || order.updatedAt || order.createdAt;
    expiresAt = addDaysIso(startsAt, durationDays);
  } else if (startsAt && !expiresAt && durationDays > 0) {
    expiresAt = addDaysIso(startsAt, durationDays);
  }

  return {
    warrantyCode,
    durationDays,
    startsAt,
    expiresAt,
    terms: existing?.terms?.trim() || DEFAULT_WARRANTY_TERMS,
    voided: Boolean(existing?.voided),
    updatedBy: existing?.updatedBy,
    updatedAt: existing?.updatedAt,
  };
}

export function computeWarrantyState(order: RepairOrder): ComputedWarrantyState {
  const info = resolveOrderWarranty(order);
  const nowMs = Date.now();

  if (info.voided) {
    return {
      warrantyCode: info.warrantyCode,
      durationDays: info.durationDays,
      status: 'VOID',
      startsAt: info.startsAt,
      expiresAt: info.expiresAt,
      daysRemaining: 0,
      terms: info.terms || DEFAULT_WARRANTY_TERMS,
      voided: true,
    };
  }

  if (info.durationDays === 0) {
    return {
      warrantyCode: info.warrantyCode,
      durationDays: 0,
      status: 'EXPIRED',
      startsAt: info.startsAt,
      expiresAt: info.expiresAt,
      daysRemaining: 0,
      terms: info.terms || DEFAULT_WARRANTY_TERMS,
      voided: false,
    };
  }

  if (!info.startsAt || !info.expiresAt) {
    return {
      warrantyCode: info.warrantyCode,
      durationDays: info.durationDays,
      status: 'PENDING_ACTIVATION',
      daysRemaining: info.durationDays,
      terms: info.terms || DEFAULT_WARRANTY_TERMS,
      voided: false,
    };
  }

  const expiresMs = new Date(info.expiresAt).getTime();
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) {
    return {
      warrantyCode: info.warrantyCode,
      durationDays: info.durationDays,
      status: 'EXPIRED',
      startsAt: info.startsAt,
      expiresAt: info.expiresAt,
      daysRemaining: 0,
      terms: info.terms || DEFAULT_WARRANTY_TERMS,
      voided: false,
    };
  }

  const daysRemaining = Math.max(1, Math.ceil((expiresMs - nowMs) / (1000 * 60 * 60 * 24)));
  return {
    warrantyCode: info.warrantyCode,
    durationDays: info.durationDays,
    status: 'ACTIVE',
    startsAt: info.startsAt,
    expiresAt: info.expiresAt,
    daysRemaining,
    terms: info.terms || DEFAULT_WARRANTY_TERMS,
    voided: false,
  };
}

export function resolveOrderReceipt(order: RepairOrder): PaymentReceiptInfo {
  const existing = order.paymentReceipt;
  const breakdown = calculateOrderPaymentBreakdown(order);

  return {
    receiptNumber: existing?.receiptNumber || generateReceiptNumber(order.orderNumber),
    repairCostUsd: breakdown.repairCostUsd,
    travelFeeUsd: breakdown.travelFeeUsd,
    subtotalUsd: breakdown.subtotalUsd,
    taxRate: breakdown.taxRate,
    taxAmountUsd: breakdown.taxAmountUsd,
    amountUsd: breakdown.totalUsd,
    status: existing?.status ?? 'PENDING',
    paymentMethod: existing?.paymentMethod || DEFAULT_PAYMENT_METHOD_ES,
    clientSignatureDataUrl: existing?.clientSignatureDataUrl,
    clientSignedName: existing?.clientSignedName,
    clientSignedAt: existing?.clientSignedAt,
    collectedById: existing?.collectedById,
    collectedByName: existing?.collectedByName,
    digitalCopyStoredAt: existing?.digitalCopyStoredAt,
    deliveryNotes: existing?.deliveryNotes,
    issuedAt: existing?.issuedAt || order.createdAt,
    paidAt: existing?.paidAt,
  };
}

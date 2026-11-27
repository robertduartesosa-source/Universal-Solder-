import { DEVICE_CATEGORIES } from '@/lib/stages';
import { generateUpsTrackingNumber } from '@/lib/order-key';
import type {
  DeviceCategory,
  FulfillmentMethodsConfig,
  ShippingAddress,
  UpsShippingLabelData,
  WorkshopAddress,
} from '@/types/snapfix';

export const DEFAULT_FULFILLMENT_METHODS_CONFIG: FulfillmentMethodsConfig = {
  UPS_SHIPPING: true,
  LOCAL_PICKUP: true,
  OMAHA_DROPOFF: true,
};

export const DEFAULT_WORKSHOP_HOURS_ES = 'Lun - Sáb · 9:00 AM - 6:30 PM CST';
export const DEFAULT_WORKSHOP_HOURS_EN = 'Mon - Sat · 9:00 AM - 6:30 PM CST';

export function formatWorkshopHours(
  hours: string | undefined,
  locale: 'es' | 'en'
): string {
  const cleaned = hours?.trim() || '';
  if (!cleaned) return '';
  if (cleaned === DEFAULT_WORKSHOP_HOURS_ES || cleaned === DEFAULT_WORKSHOP_HOURS_EN) {
    return locale === 'en' ? DEFAULT_WORKSHOP_HOURS_EN : DEFAULT_WORKSHOP_HOURS_ES;
  }
  return cleaned;
}

export const DEFAULT_WORKSHOP_ADDRESS: WorkshopAddress = {
  facilityName: 'UniversSolder',
  streetAddress: '1412 Farnam St, Suite 300',
  city: 'Omaha',
  state: 'NE',
  zipCode: '68102',
  phone: '(402) 555-0199',
  hours: DEFAULT_WORKSHOP_HOURS_ES,
};

/** Compatibilidad retroactiva para inicialización por defecto */
export const SNAPFIX_OMAHA_FACILITY = {
  name: DEFAULT_WORKSHOP_ADDRESS.facilityName,
  address: DEFAULT_WORKSHOP_ADDRESS.streetAddress,
  cityStateZip: `${DEFAULT_WORKSHOP_ADDRESS.city.toUpperCase()}, ${DEFAULT_WORKSHOP_ADDRESS.state.toUpperCase()} ${DEFAULT_WORKSHOP_ADDRESS.zipCode}`,
  phone: DEFAULT_WORKSHOP_ADDRESS.phone || '',
  hours: DEFAULT_WORKSHOP_ADDRESS.hours || '',
};

export function formatWorkshopCityStateZip(addr: WorkshopAddress): string {
  return `${addr.city.trim().toUpperCase()}, ${addr.state.trim().toUpperCase()} ${addr.zipCode.trim()}`;
}

export function formatWorkshopShortLocation(addr: WorkshopAddress): string {
  return `${addr.city.trim().toUpperCase()}, ${addr.state.trim().toUpperCase()}`;
}

export function buildUpsRoutingCode(addr: WorkshopAddress): string {
  const st = addr.state.trim().toUpperCase().slice(0, 2) || 'NE';
  const zipPrefix = addr.zipCode.replace(/\D/g, '').slice(0, 3).padEnd(3, '0');
  return `${st} ${zipPrefix} 9-01`;
}

export function createUpsPrepaidLabel(params: {
  orderNumber: string;
  barcodeId: string;
  customerName: string;
  category: DeviceCategory;
  shippingAddress?: ShippingAddress;
  workshopAddress?: WorkshopAddress;
}): UpsShippingLabelData {
  const categoryMeta = DEVICE_CATEGORIES.find((c) => c.key === params.category);
  const weightLbs = categoryMeta?.estimatedWeightLbs ?? 4.0;
  const trackingNumber = generateUpsTrackingNumber(params.orderNumber);

  const facility = params.workshopAddress ?? DEFAULT_WORKSHOP_ADDRESS;
  const addr = params.shippingAddress;
  const fromAddress = addr?.streetAddress?.trim() || '1200 Main Street';
  const fromCityStateZip = addr
    ? `${addr.city.trim()}, ${addr.state.trim().toUpperCase()} ${addr.zipCode.trim()}`
    : 'DES MOINES, IA 50309';

  return {
    orderNumber: params.orderNumber,
    barcodeId: params.barcodeId,
    carrier: 'UPS',
    serviceLevel: 'UPS GROUND PREPAID',
    upsTrackingNumber: trackingNumber,
    upsRoutingCode: buildUpsRoutingCode(facility),
    weightLbs,
    fromName: params.customerName.toUpperCase(),
    fromAddress: fromAddress.toUpperCase(),
    fromCityStateZip: fromCityStateZip.toUpperCase(),
    toFacilityName: facility.facilityName.trim().toUpperCase(),
    toAddress: facility.streetAddress.trim().toUpperCase(),
    toCityStateZip: formatWorkshopCityStateZip(facility),
    isPrepaid: true,
    generatedAt: new Date().toISOString(),
  };
}

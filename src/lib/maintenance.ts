import type {
  MaintenanceAlertInfo,
  MaintenanceAlertState,
  MarketingEmailConfig,
  RepairOrder,
} from '@/types/snapfix';

export const DEFAULT_MAINTENANCE_INTERVAL_DAYS = 180;

export const DEFAULT_MARKETING_EMAIL_CONFIG: MarketingEmailConfig = {
  marketingEmail: '',
  senderName: 'UniversSolder Workshop',
  smtpHost: '',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: '',
  hasSmtpPassword: false,
};

export const MAINTENANCE_TIME_SLOTS = [
  { value: '09:00 - 11:00', labelEs: '09:00 AM – 11:00 AM', labelEn: '9:00 AM – 11:00 AM' },
  { value: '11:00 - 13:00', labelEs: '11:00 AM – 01:00 PM', labelEn: '11:00 AM – 1:00 PM' },
  { value: '14:00 - 16:00', labelEs: '02:00 PM – 04:00 PM', labelEn: '2:00 PM – 4:00 PM' },
  { value: '16:00 - 18:00', labelEs: '04:00 PM – 06:00 PM', labelEn: '4:00 PM – 6:00 PM' },
];

export function toDateOnlyString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateInput(days: number, baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + Math.max(0, Math.round(days)));
  return toDateOnlyString(d);
}

/**
 * Normaliza una fecha YYYY-MM-DD o ISO a su parte calendario YYYY-MM-DD.
 */
export function extractDateOnly(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
    return isoOrDate.trim();
  }
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 10);
  return toDateOnlyString(d);
}

/**
 * Calcula diferencia en días calendario:
 * - > 0: faltan N días
 * - 0: vence HOY
 * - < 0: vencido hace |N| días
 */
export function diffDaysFromToday(targetIsoOrDate: string, now: Date = new Date()): number {
  const targetStr = extractDateOnly(targetIsoOrDate);
  const todayStr = toDateOnlyString(now);
  const targetMs = Date.parse(`${targetStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return 0;
  return Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

export interface ComputedMaintenanceState {
  enabled: boolean;
  state: MaintenanceAlertState;
  isDue: boolean;
  daysUntilDue: number;
  scheduledDateLabel: string;
  recurringEnabled: boolean;
  originalIntervalDays: number;
  spawnedOrderNumber?: string;
  alert?: MaintenanceAlertInfo;
}

export function formatMaintenanceInterval(
  days: number,
  locale: 'es' | 'en' = 'es'
): string {
  const safe = Math.max(0, Math.round(days));
  if (safe === 0) {
    return locale === 'en' ? 'Same day (0 days)' : 'Mismo día (0 días)';
  }
  if (safe === 365) {
    return locale === 'en' ? 'Every 1 year (365 days)' : 'Cada 1 año (365 días)';
  }
  if (safe === 180) {
    return locale === 'en' ? 'Every 6 months (180 days)' : 'Cada 6 meses (180 días)';
  }
  if (safe === 1) {
    return locale === 'en' ? 'Every 1 day' : 'Cada 1 día';
  }
  return locale === 'en' ? `Every ${safe} days` : `Cada ${safe} días`;
}

export function isOrderFinalized(order: RepairOrder): boolean {
  return (
    order.currentStage === 'READY_OR_SHIPPED' ||
    Boolean(order.deliveryConfirmation?.confirmed)
  );
}

/**
 * Una orden es elegible para citas o activación de mantenimiento recurrente por el cliente
 * únicamente cuando la orden está finalizada (Etapa 6 Listo/Enviado o Recibida) y el
 * técnico estipuló expresamente que el dispositivo lleva mantenimiento.
 */
export function isOrderEligibleForClientMaintenance(order: RepairOrder): boolean {
  return (
    isOrderFinalized(order) &&
    Boolean(order.maintenanceAlert?.enabled) &&
    !order.maintenanceAlert?.completedAt
  );
}

export function computeMaintenanceState(
  order: RepairOrder,
  now: Date = new Date()
): ComputedMaintenanceState {
  const alert = order.maintenanceAlert;
  const originalIntervalDays =
    alert?.originalIntervalDays ?? alert?.intervalDays ?? DEFAULT_MAINTENANCE_INTERVAL_DAYS;
  const recurringEnabled = Boolean(alert?.enabled) && alert?.recurringEnabled !== false;

  if (!alert || !alert.enabled) {
    return {
      enabled: false,
      state: 'DISABLED',
      isDue: false,
      daysUntilDue: 0,
      scheduledDateLabel: '',
      recurringEnabled,
      originalIntervalDays,
      spawnedOrderNumber: alert?.spawnedOrderNumber,
      alert,
    };
  }

  const scheduledDateLabel = extractDateOnly(alert.scheduledFor);
  const daysUntilDue = diffDaysFromToday(scheduledDateLabel, now);

  if (alert.completedAt) {
    return {
      enabled: true,
      state: 'COMPLETED',
      isDue: false,
      daysUntilDue,
      scheduledDateLabel,
      recurringEnabled,
      originalIntervalDays,
      spawnedOrderNumber: alert.spawnedOrderNumber,
      alert,
    };
  }

  if (alert.appointmentId || alert.spawnedOrderNumber) {
    return {
      enabled: true,
      state: 'APPOINTMENT_BOOKED',
      isDue: daysUntilDue <= 0,
      daysUntilDue,
      scheduledDateLabel,
      recurringEnabled,
      originalIntervalDays,
      spawnedOrderNumber: alert.spawnedOrderNumber,
      alert,
    };
  }

  if (daysUntilDue <= 0) {
    return {
      enabled: true,
      state: alert.emailSentAt ? 'NOTIFIED' : 'DUE',
      isDue: true,
      daysUntilDue,
      scheduledDateLabel,
      recurringEnabled,
      originalIntervalDays,
      spawnedOrderNumber: alert.spawnedOrderNumber,
      alert,
    };
  }

  return {
    enabled: true,
    state: 'SCHEDULED',
    isDue: false,
    daysUntilDue,
    scheduledDateLabel,
    recurringEnabled,
    originalIntervalDays,
    spawnedOrderNumber: alert.spawnedOrderNumber,
    alert,
  };
}

export function formatMaintenanceDate(
  isoOrDate?: string,
  locale: 'es' | 'en' = 'es'
): string {
  const dateOnly = extractDateOnly(isoOrDate);
  if (!dateOnly) return '—';
  try {
    const [y, m, d] = dateOnly.split('-').map(Number);
    const localDate = new Date(y, (m || 1) - 1, d || 1);
    return localDate.toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return dateOnly;
  }
}

export function sanitizeMarketingConfigForClient(
  config: MarketingEmailConfig
): MarketingEmailConfig {
  return {
    marketingEmail: config.marketingEmail || '',
    senderName: config.senderName || DEFAULT_MARKETING_EMAIL_CONFIG.senderName,
    smtpHost: config.smtpHost || '',
    smtpPort: config.smtpHost ? config.smtpPort || 587 : undefined,
    smtpSecure: config.smtpHost ? Boolean(config.smtpSecure) : false,
    smtpUser: config.smtpUser || '',
    hasSmtpPassword: Boolean(config.smtpPasswordEncrypted || config.hasSmtpPassword),
    updatedAt: config.updatedAt,
  };
}

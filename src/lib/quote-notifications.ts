'use client';

import type { RepairOrder } from '@/types/snapfix';

export type BrowserNotificationState = NotificationPermission | 'unsupported';

const NOTIFICATION_ENABLED_STORAGE_KEY = 'universsolder_quote_notifications_enabled';

/**
 * Determina si una orden aún está en fase de cotización online pendiente
 * (esperando evaluación técnica, esperando respuesta del cliente o eligiendo forma de entrega)
 * y por lo tanto pertenece a la sección "Cotizaciones Pendientes" y NO a la "Cola del Taller".
 */
export function isPendingQuoteOrder(order: RepairOrder): boolean {
  if (order.archived || order.deliveryConfirmation?.confirmed) return false;
  return (
    order.evaluationStatus === 'PENDING_EVALUATION' ||
    order.evaluationStatus === 'EVALUATION_APPROVED' ||
    order.evaluationStatus === 'CLIENT_ACCEPTED'
  );
}

/**
 * Identifica si la cotización provino del atajo público "Cotizar mi Equipo" en la página de inicio.
 */
export function isHomepageOnlineQuote(order: RepairOrder): boolean {
  return (
    order.quoteOrigin === 'HOMEPAGE_SHORTCUT' ||
    order.userId.startsWith('guest_')
  );
}

export function getBrowserNotificationPermission(): BrowserNotificationState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function getStoredQuoteAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_ENABLED_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setStoredQuoteAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFICATION_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignora si el almacenamiento local está restringido
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

/**
 * Reproduce un tono corto y agradable usando Web Audio API cuando entra una nueva cotización.
 */
export function playNewQuoteChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 659.25, start: 0, dur: 0.12 },
      { freq: 880, start: 0.14, dur: 0.18 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // El navegador bloqueó audio automático; no es crítico
  }
}

/**
 * Dispara una notificación nativa del navegador cada vez que entra una nueva cotización online.
 */
export function showNewQuoteBrowserNotification(
  order: RepairOrder,
  locale: 'es' | 'en',
  onSelect?: () => void
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const isEn = locale === 'en';
  const title = isEn
    ? `New Online Quote · ${order.orderNumber}`
    : `Nueva Cotización Pendiente · ${order.orderNumber}`;
  const issuePreview = order.device.issueDescription
    ? order.device.issueDescription.slice(0, 110)
    : isEn
      ? 'Tap to inspect photos and submit quote.'
      : 'Toca para revisar fotos y enviar cotización.';
  const body = `${order.device.brand} ${order.device.model} — ${issuePreview}`;

  try {
    const notification = new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: `universsolder-quote-${order.orderNumber}`,
      requireInteraction: true,
    });
    notification.onclick = () => {
      window.focus();
      onSelect?.();
      notification.close();
    };
    return true;
  } catch {
    // Respaldo para navegadores móviles / PWA que exigen ServiceWorkerRegistration.showNotification
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            tag: `universsolder-quote-${order.orderNumber}`,
          })
        )
        .catch(() => {});
      return true;
    }
    return false;
  }
}

export function showNotificationsActivatedTest(locale: 'es' | 'en'): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const isEn = locale === 'en';
  const title = isEn
    ? 'UniversSolder · Quote Alerts Active'
    : 'UniversSolder · Alertas de Cotización Activas';
  const body = isEn
    ? 'You will receive a browser notification every time a new online quote arrives.'
    : 'Recibirás una notificación del navegador cada vez que entre una nueva cotización online.';

  try {
    const n = new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'universsolder-quote-alerts-enabled',
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
          })
        )
        .catch(() => {});
      return true;
    }
    return false;
  }
}

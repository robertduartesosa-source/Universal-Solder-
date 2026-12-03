'use client';

import { apiFetch } from '@/lib/api-client';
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

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosBrowserNotInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true;
  return !isStandalone;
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

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    // Puede que ya esté registrado o bloqueado en entorno local
  }
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function getCurrentDevicePushSubscribed(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

/**
 * Suscribe este dispositivo/teléfono a Web Push real (VAPID + Service Worker)
 * para recibir alertas del taller aunque la app y el navegador estén cerrados.
 */
export async function subscribeCurrentDeviceToWebPush(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      error: isIosBrowserNotInstalled()
        ? 'En iPhone/iPad, agrega UniversSolder a tu pantalla de inicio (Compartir → Añadir a pantalla de inicio) para activar notificaciones en segundo plano.'
        : 'Este navegador no soporta Web Push en segundo plano.',
    };
  }

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (!reg) {
      return { ok: false, error: 'Service Worker no disponible todavía.' };
    }

    const { publicKey } = await apiFetch<{ publicKey: string }>(
      '/api/push/vapid-public-key'
    );
    if (!publicKey) {
      return { ok: false, error: 'No se pudo obtener la llave pública Push.' };
    }

    const applicationServerKey = urlBase64ToUint8Array(publicKey);
    let subscription = await reg.pushManager.getSubscription();

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      // Re-suscribe si las llaves están incompletas
      await subscription.unsubscribe().catch(() => false);
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const finalJson = subscription.toJSON();
    if (!finalJson.endpoint || !finalJson.keys?.p256dh || !finalJson.keys?.auth) {
      return { ok: false, error: 'No se pudieron generar las llaves de suscripción Push.' };
    }

    await apiFetch('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        endpoint: finalJson.endpoint,
        keys: {
          p256dh: finalJson.keys.p256dh,
          auth: finalJson.keys.auth,
        },
      }),
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo activar las notificaciones Push en segundo plano.',
    };
  }
}

export async function unsubscribeCurrentDeviceFromWebPush(): Promise<void> {
  if (!isWebPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await apiFetch('/api/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
      }).catch(() => undefined);
      await sub.unsubscribe().catch(() => false);
    }
  } catch {
    // No crítico
  }
}

export async function sendServerTestWebPush(): Promise<{
  ok: boolean;
  sent: number;
  total: number;
}> {
  try {
    return await apiFetch<{ ok: boolean; sent: number; total: number }>(
      '/api/push/test',
      { method: 'POST' }
    );
  } catch {
    return { ok: false, sent: 0, total: 0 };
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
  const tag = `universsolder-new-${order.orderNumber}`;

  try {
    const notification = new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      requireInteraction: true,
    });
    notification.onclick = () => {
      window.focus();
      onSelect?.();
      notification.close();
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
            tag,
            data: { url: `/admin?order=${encodeURIComponent(order.orderNumber)}` },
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
    ? 'UniversSolder · Background Push Active'
    : 'UniversSolder · Push en 2do Plano Activo';
  const body = isEn
    ? 'You will receive alerts for every new quote or order even when the app is closed.'
    : 'Recibirás alertas de cada nueva cotización u orden aunque la app esté cerrada.';

  try {
    const n = new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'universsolder-push-test',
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
            tag: 'universsolder-push-test',
          })
        )
        .catch(() => {});
      return true;
    }
    return false;
  }
}

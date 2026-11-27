'use client';

const CHANNEL_NAME = 'snapfix-live-sync';
const STORAGE_PING_KEY = 'snapfix_live_sync_ping';

interface SyncPayload {
  orderNumber?: string;
  at: number;
}

/**
 * Notifica instantáneamente a todas las demás pestañas abiertas (Taller, Admin Máster,
 * Portal Cliente y Seguimiento) que una orden cambió en el servidor.
 */
export function notifyOrdersChanged(orderNumber?: string): void {
  if (typeof window === 'undefined') return;
  const payload: SyncPayload = { orderNumber, at: Date.now() };
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignorar si el navegador restringe BroadcastChannel
  }
  try {
    window.localStorage.setItem(STORAGE_PING_KEY, JSON.stringify(payload));
  } catch {
    // ignorar en modo privado estricto
  }
}

/**
 * Suscribe una vista para refrescarse silenciosamente cuando:
 * 1) Otra pestaña modifica una orden (BroadcastChannel / storage event, <50ms)
 * 2) El usuario regresa a la pestaña (visibilitychange / focus)
 * 3) Pasa el intervalo periódico mientras la pestaña está visible (para cambios desde otros dispositivos)
 */
export function subscribeToOrdersSync(options: {
  onSync: (orderNumber?: string) => void;
  intervalMs?: number;
  orderNumberFilter?: string;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  const { onSync, intervalMs = 6000, orderNumberFilter } = options;
  let lastTriggerAt = 0;

  const trigger = (incomingOrderNumber?: string, force = false) => {
    if (
      orderNumberFilter &&
      incomingOrderNumber &&
      incomingOrderNumber.toUpperCase() !== orderNumberFilter.toUpperCase()
    ) {
      return;
    }
    const now = Date.now();
    if (!force && now - lastTriggerAt < 400) return;
    lastTriggerAt = now;
    onSync(incomingOrderNumber);
  };

  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<SyncPayload>) => {
        trigger(event.data?.orderNumber, true);
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_PING_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as SyncPayload;
      trigger(parsed.orderNumber, true);
    } catch {
      trigger(undefined, true);
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      trigger(undefined);
    }
  };

  const onFocus = () => {
    trigger(undefined);
  };

  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);

  const timer =
    intervalMs > 0
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            trigger(undefined);
          }
        }, intervalMs)
      : null;

  return () => {
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
    }
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
    if (timer !== null) {
      window.clearInterval(timer);
    }
  };
}

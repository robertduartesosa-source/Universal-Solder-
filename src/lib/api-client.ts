import { notifyOrdersChanged } from './live-sync';

/**
 * Cliente API unificado compatible con Next.js Web y Capacitor iOS/Android.
 * En Web usa rutas relativas (/api/...). En Capacitor usa NEXT_PUBLIC_API_BASE_URL.
 */
export function apiUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, '') || '';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

function getCurrentClientLocale(): 'es' | 'en' {
  if (typeof document !== 'undefined' && document.documentElement.lang === 'en') {
    return 'en';
  }
  return 'es';
}

function extractOrderNumberFromPath(path: string): string | undefined {
  const match = path.match(/\/api\/orders\/([^/?]+)/i);
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const locale = getCurrentClientLocale();
  const method = (options.method || 'GET').toUpperCase();
  const res = await fetch(apiUrl(path), {
    ...options,
    cache: options.cache ?? 'no-store',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-SnapFix-Locale': locale,
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : locale === 'en'
          ? `Server error (${res.status})`
          : `Error de servidor (${res.status})`
    );
  }

  // Notifica al instante a otras pestañas (taller <-> cliente) cuando cambia una orden o disponibilidad
  if (
    method !== 'GET' &&
    (path.startsWith('/api/orders') || path.startsWith('/api/fulfillment-methods'))
  ) {
    const orderNum =
      (data as { order?: { orderNumber?: string } })?.order?.orderNumber ||
      extractOrderNumberFromPath(path);
    notifyOrdersChanged(orderNum);
  }

  return data as T;
}

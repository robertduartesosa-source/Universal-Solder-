'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertCircle, ScanBarcode, X } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { useLanguage } from './LanguageProvider';
import { isCanonicalOrderKey, isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import type { RepairOrder } from '@/types/snapfix';

export const SCAN_ERROR_EVENT = 'snapfix:scan-error';
export const SCAN_ORDER_FOUND_EVENT = 'snapfix:barcode-scanned';

export function emitScanErrorStrip(detail: { code?: string; message?: string }) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SCAN_ERROR_EVENT, { detail }));
}

interface RedStripAlert {
  id: number;
  code?: string;
  message: string;
}

/**
 * Escucha globalmente cualquier lectura de un escáner láser 2D (HID USB/Bluetooth)
 * una vez que el técnico (o Admin Máster) haya iniciado sesión, sin importar en qué
 * página de la web se encuentre:
 * - Si el código pertenece a una orden real accesible -> abre automáticamente esa orden.
 * - Si NO es una orden real -> no navega ni cambia nada, solo muestra una tira roja superior.
 * - Si el cursor está dentro de un campo marcado con `data-barcode-scan-input="true"`,
 *   permite que el código aparezca directamente en el buscador y ese campo lo procesa.
 */
export default function GlobalBarcodeScannerListener() {
  const { user } = useAuth();
  const { locale, t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();

  const isStaff =
    (user?.role === 'TECHNICIAN' && user?.emailVerified !== false) ||
    (user?.role === 'MASTER_ADMIN' && user?.emailVerified !== false) ||
    user?.role === 'ADMIN';

  const [alert, setAlert] = useState<RedStripAlert | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const startTimeRef = useRef(0);
  const idleFlushTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const showRedStrip = useCallback((message: string, code?: string) => {
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
    }
    setAlert({ id: Date.now(), message, code });
    dismissTimerRef.current = window.setTimeout(() => {
      setAlert(null);
    }, 4500);
  }, []);

  const resetBuffer = useCallback(() => {
    bufferRef.current = '';
    lastKeyTimeRef.current = 0;
    startTimeRef.current = 0;
    if (idleFlushTimerRef.current) {
      window.clearTimeout(idleFlushTimerRef.current);
      idleFlushTimerRef.current = null;
    }
  }, []);

  const resolveGlobalScan = useCallback(
    async (rawCode: string) => {
      const normalized = normalizeOrderKey(rawCode);
      if (!normalized || normalized.length < 5 || busyRef.current) return;

      busyRef.current = true;
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(normalized)}?workshop=1`,
          {
            credentials: 'include',
            cache: 'no-store',
            headers: {
              'X-SnapFix-Locale': locale,
            },
          }
        );

        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (res.status === 403 && data.error) {
            showRedStrip(data.error, normalized);
          } else {
            showRedStrip(
              isWarrantyKey(normalized)
                ? t('Garantía / Orden no encontrada', 'Warranty / Order not found')
                : t('Orden no encontrada', 'Order not found'),
              normalized
            );
          }
          return;
        }

        const data = (await res.json()) as {
          order?: RepairOrder;
          lookupType?: 'ORDER' | 'WARRANTY';
        };
        if (!data.order) {
          showRedStrip(
            isWarrantyKey(normalized)
              ? t('Garantía / Orden no encontrada', 'Warranty / Order not found')
              : t('Orden no encontrada', 'Order not found'),
            normalized
          );
          return;
        }

        setAlert(null);
        const orderNumber = data.order.orderNumber;
        const isWarrantyScan =
          data.lookupType === 'WARRANTY' || isWarrantyKey(normalized);
        const queryCode = isWarrantyScan ? normalized : orderNumber;
        const targetUrl = `/admin?order=${encodeURIComponent(queryCode)}${
          isWarrantyScan ? '&scan=warranty' : ''
        }`;

        if (pathname === '/admin') {
          window.dispatchEvent(
            new CustomEvent(SCAN_ORDER_FOUND_EVENT, {
              detail: { order: data.order, code: queryCode, isWarrantyScan },
            })
          );
          router.replace(targetUrl, {
            scroll: false,
          });
        } else {
          router.push(targetUrl);
        }
      } catch {
        showRedStrip(t('Orden no encontrada', 'Order not found'), normalized);
      } finally {
        busyRef.current = false;
      }
    },
    [locale, pathname, router, showRedStrip, t]
  );

  // Permite que los buscadores de escaneo (/admin, /master-admin) disparen la misma tira roja superior
  useEffect(() => {
    const onExternalError = (event: Event) => {
      const custom = event as CustomEvent<{ code?: string; message?: string }>;
      const msg =
        custom.detail?.message?.trim() || t('Orden no encontrada', 'Order not found');
      showRedStrip(msg, custom.detail?.code);
    };
    window.addEventListener(SCAN_ERROR_EVENT, onExternalError);
    return () => {
      window.removeEventListener(SCAN_ERROR_EVENT, onExternalError);
      if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    };
  }, [showRedStrip, t]);

  // Listener global de teclado HID para escáner láser 2D en cualquier parte de la web
  useEffect(() => {
    if (!isStaff) {
      resetBuffer();
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      // Si el usuario está escribiendo o escaneando dentro de cualquier input (incluyendo el buscador de escaneo),
      // no interceptamos para que el texto aparezca naturalmente en ese campo.
      if (isEditable) {
        resetBuffer();
        return;
      }

      const now = Date.now();
      const delta = lastKeyTimeRef.current ? now - lastKeyTimeRef.current : 0;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const candidate = bufferRef.current;
        const totalMs = startTimeRef.current ? now - startTimeRef.current : 9999;
        const avgPerChar = candidate.length > 1 ? totalMs / (candidate.length - 1) : 999;
        resetBuffer();

        // Aceptar si fue una ráfaga rápida de escáner láser (< 90ms/carácter) o un código SFX completo
        const looksLikeLaserBurst =
          candidate.length >= 5 && (avgPerChar <= 90 || isCanonicalOrderKey(candidate));

        if (looksLikeLaserBurst) {
          e.preventDefault();
          void resolveGlobalScan(candidate);
        }
        return;
      }

      if (e.key.length !== 1) return;

      // Si pasó demasiado tiempo desde la tecla anterior, empezar un nuevo buffer de escaneo
      if (lastKeyTimeRef.current && delta > 95) {
        bufferRef.current = '';
        startTimeRef.current = now;
      }
      if (!bufferRef.current) {
        startTimeRef.current = now;
      }

      bufferRef.current += e.key;
      lastKeyTimeRef.current = now;

      // Respaldo para escáneres láser 2D configurados SIN sufijo Enter:
      // si tras 140ms el buffer contiene un código SFX-YYYY-NNNNN completo y rápido, dispara automáticamente.
      if (idleFlushTimerRef.current) {
        window.clearTimeout(idleFlushTimerRef.current);
      }
      idleFlushTimerRef.current = window.setTimeout(() => {
        const snapshot = bufferRef.current;
        const elapsed = startTimeRef.current ? Date.now() - startTimeRef.current : 9999;
        const avg = snapshot.length > 1 ? elapsed / snapshot.length : 999;
        resetBuffer();
        if (snapshot.length >= 12 && avg <= 95 && isCanonicalOrderKey(snapshot)) {
          void resolveGlobalScan(snapshot);
        }
      }, 140);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      resetBuffer();
    };
  }, [isStaff, resetBuffer, resolveGlobalScan]);

  if (!alert) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="no-print snap-scan-error-strip fixed left-0 right-0 top-0 z-[100] border-b border-red-700 shadow-lg"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5 text-xs font-extrabold sm:text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="truncate">{alert.message}</span>
          {alert.code && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 font-mono text-xs font-black tracking-wider">
              <ScanBarcode className="h-3.5 w-3.5" />
              {alert.code}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAlert(null)}
          aria-label={t('Cerrar aviso', 'Dismiss alert')}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/15 transition hover:bg-black/30"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

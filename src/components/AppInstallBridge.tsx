'use client';

import { useEffect } from 'react';

/**
 * Registra el Service Worker ligero de SnapFix para habilitar la instalación
 * como app (PWA) y la captura de enlaces hacia la app instalada sin interferir
 * con las sesiones ni las APIs en vivo.
 */
export default function AppInstallBridge() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    const isSecure = window.location.protocol === 'https:' || isLocalhost;
    if (!isSecure) return;

    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Ignorar si el navegador bloquea service workers (ej. modo incógnito estricto)
    });
  }, []);

  return null;
}

'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Download, Share, PlusSquare, X, WifiOff, Wifi, Smartphone } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_STORAGE_KEY = 'universsolder_pwa_banner_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

export const PWA_OPEN_INSTALL_EVENT = 'universsolder:pwa-open-install';
export const PWA_STATE_CHANGE_EVENT = 'universsolder:pwa-state-change';

export interface PwaInstallStateDetail {
  canInstall: boolean;
  isStandalone: boolean;
  isIos: boolean;
}

/**
 * Puente PWA de UniversSolder:
 * - Registra el Service Worker en navegadores compatibles (offline + instalación).
 * - En modo teléfono (< 768px) únicamente, muestra experiencia de instalación nativa
 *   (prompt directo en Android Chrome/Edge o guía visual paso a paso en iPhone Safari)
 *   e indicador nativo de estado de red. En PC no muestra ningún elemento visual.
 */
export default function AppInstallBridge() {
  const { t } = useLanguage();
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [hasNativePrompt, setHasNativePrompt] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [networkStatus, setNetworkStatus] = useState<'online' | 'offline' | 'restored'>('online');

  const emitPwaState = useCallback((canInstall: boolean, standalone: boolean, ios: boolean) => {
    if (typeof window === 'undefined') return;
    const detail: PwaInstallStateDetail = { canInstall, isStandalone: standalone, isIos: ios };
    (window as unknown as { __universsolderPwaState?: PwaInstallStateDetail }).__universsolderPwaState =
      detail;
    window.dispatchEvent(new CustomEvent<PwaInstallStateDetail>(PWA_STATE_CHANGE_EVENT, { detail }));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Registrar Service Worker de producción
    if ('serviceWorker' in navigator) {
      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      const isSecure = window.location.protocol === 'https:' || isLocalhost;
      if (isSecure) {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      }
    }

    // 2. Detectar viewport móvil (< 768px), modo standalone e iOS Safari
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const standaloneMq = window.matchMedia('(display-mode: standalone)');

    const checkStandalone = () =>
      standaloneMq.matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

    const ua = window.navigator.userAgent || '';
    const isIosDevice =
      /iPhone|iPad|iPod/i.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const isSafariEngine = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    const iosSafariDetected = isIosDevice && isSafariEngine;

    const standaloneNow = checkStandalone();
    const mobileNow = mobileMq.matches;

    setIsMobileViewport(mobileNow);
    setIsStandalone(standaloneNow);
    setIsIosSafari(iosSafariDetected);

    // Verificar si el usuario descartó recientemente el banner
    try {
      const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
      const ts = raw ? Number(raw) : 0;
      const recentlyDismissed = Number.isFinite(ts) && ts > 0 && Date.now() - ts < DISMISS_TTL_MS;
      setBannerDismissed(recentlyDismissed);
    } catch {
      setBannerDismissed(false);
    }

    // Aplicar clase de modo standalone en <html> para ajustes finos en móvil instalado
    document.documentElement.classList.toggle('pwa-standalone', standaloneNow);

    const syncBannerCapability = (nativeAvailable: boolean) => {
      const standaloneState = checkStandalone();
      const canInstallMobile =
        mobileMq.matches && !standaloneState && (nativeAvailable || iosSafariDetected);
      emitPwaState(canInstallMobile, standaloneState, iosSafariDetected);
    };

    syncBannerCapability(false);

    const onBeforeInstallPrompt = (e: Event) => {
      // Solo interceptar para mostrar experiencia nativa en modo teléfono
      if (!mobileMq.matches) return;
      e.preventDefault();
      deferredPromptRef.current = e as BeforeInstallPromptEvent;
      setHasNativePrompt(true);
      syncBannerCapability(true);
    };

    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      setHasNativePrompt(false);
      setIsStandalone(true);
      setShowIosGuide(false);
      document.documentElement.classList.add('pwa-standalone');
      emitPwaState(false, true, iosSafariDetected);
    };

    const onMobileChange = (e: MediaQueryListEvent) => {
      setIsMobileViewport(e.matches);
      syncBannerCapability(Boolean(deferredPromptRef.current));
    };

    const onStandaloneChange = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
      document.documentElement.classList.toggle('pwa-standalone', e.matches);
      syncBannerCapability(Boolean(deferredPromptRef.current));
    };

    // Estado de red para toast estilo app móvil
    let restoreTimer = 0;
    const onOffline = () => {
      if (restoreTimer) window.clearTimeout(restoreTimer);
      setNetworkStatus('offline');
    };
    const onOnline = () => {
      setNetworkStatus('restored');
      restoreTimer = window.setTimeout(() => setNetworkStatus('online'), 2800);
    };

    if (!window.navigator.onLine) {
      setNetworkStatus('offline');
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    mobileMq.addEventListener('change', onMobileChange);
    standaloneMq.addEventListener('change', onStandaloneChange);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      if (restoreTimer) window.clearTimeout(restoreTimer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mobileMq.removeEventListener('change', onMobileChange);
      standaloneMq.removeEventListener('change', onStandaloneChange);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [emitPwaState]);

  const handleInstallClick = useCallback(async () => {
    const promptEvent = deferredPromptRef.current;
    if (promptEvent) {
      setInstalling(true);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === 'accepted') {
          deferredPromptRef.current = null;
          setHasNativePrompt(false);
        }
      } catch {
        // Ignorar cancelación del sistema operativo
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (isIosSafari) {
      setShowIosGuide(true);
    }
  }, [isIosSafari]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenInstall = () => {
      void handleInstallClick();
    };
    window.addEventListener(PWA_OPEN_INSTALL_EVENT, onOpenInstall);
    return () => window.removeEventListener(PWA_OPEN_INSTALL_EVENT, onOpenInstall);
  }, [handleInstallClick]);

  const handleDismissBanner = () => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignorar si storage está bloqueado
    }
  };

  // Estricto: en PC (>= 768px) no se muestra ningún elemento de app móvil
  if (!isMobileViewport) {
    return null;
  }

  const canShowInstallBanner =
    !isStandalone && !bannerDismissed && (hasNativePrompt || isIosSafari);

  return (
    <>
      {/* Indicador nativo de conexión únicamente en modo teléfono */}
      {networkStatus !== 'online' && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed inset-x-3 top-16 z-50 flex justify-center md:hidden"
        >
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-kickoff ${
              networkStatus === 'offline'
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-snap-green-border bg-snap-green-soft text-snap-green-dark'
            }`}
          >
            {networkStatus === 'offline' ? (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                <span>{t('Sin conexión a internet', 'No internet connection')}</span>
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5" />
                <span>{t('Conexión restaurada', 'Back online')}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tarjeta flotante de instalación tipo App nativa (solo teléfono, oculta si ya está instalada) */}
      {canShowInstallBanner && (
        <div className="no-print mobile-pwa-install-banner fixed inset-x-3 z-40 md:hidden">
          <div className="flex items-center gap-3 rounded-2xl border border-snap-green-border bg-white p-3 shadow-kickoff-hover">
            <img
              src="/icons/icon-192.png"
              alt="UniversSolder"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-xl border border-slate-200"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-extrabold text-slate-950">
                {t('Instalar App UniversSolder', 'Install UniversSolder App')}
              </p>
              <p className="line-clamp-2 text-[11px] leading-snug text-slate-500">
                {t(
                  'Ábrela desde tu inicio en pantalla completa como app nativa.',
                  'Add to your Home Screen for a full-screen native app experience.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              disabled={installing}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {installing ? '...' : t('Instalar', 'Install')}
            </button>
            <button
              type="button"
              onClick={handleDismissBanner}
              aria-label={t('Cerrar aviso de instalación', 'Dismiss install prompt')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hoja inferior nativa para instalar en iPhone / Safari */}
      {showIosGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Instalar en iPhone', 'Install on iPhone')}
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 md:hidden"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="mobile-ios-sheet w-full rounded-t-3xl border-t border-slate-200 bg-white px-5 pt-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-slate-300" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/icons/icon-192.png"
                  alt="UniversSolder"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-xl border border-slate-200"
                />
                <div>
                  <h2 className="text-base font-extrabold text-slate-950">
                    {t('Instalar en tu iPhone', 'Install on your iPhone')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('2 pasos rápidos desde Safari', '2 quick steps in Safari')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label={t('Cerrar', 'Close')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-5 space-y-3">
              <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <Share className="h-4 w-4" />
                </span>
                <div className="text-xs leading-relaxed text-slate-700">
                  <p className="font-extrabold text-slate-950">
                    {t('1. Toca el botón Compartir', '1. Tap the Share button')}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {t(
                      'Está en la barra inferior de Safari (icono de cuadrado con flecha hacia arriba).',
                      'Located in Safari’s bottom toolbar (square icon with upward arrow).'
                    )}
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <PlusSquare className="h-4 w-4" />
                </span>
                <div className="text-xs leading-relaxed text-slate-700">
                  <p className="font-extrabold text-slate-950">
                    {t('2. Elige "Agregar a inicio"', '2. Select "Add to Home Screen"')}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {t(
                      'Desliza hacia abajo en el menú, toca "Agregar a inicio" y luego "Agregar".',
                      'Scroll down in the menu, tap "Add to Home Screen", then tap "Add".'
                    )}
                  </p>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm active:scale-95"
            >
              <Smartphone className="h-4 w-4" />
              {t('Entendido', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

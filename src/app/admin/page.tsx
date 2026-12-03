'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ScanBarcode,
  Wrench,
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
  ExternalLink,
  Search,
  DollarSign,
  UserCheck,
  Hand,
  Clock,
  UserMinus,
  X,
  Receipt,
  Pencil,
  Trash2,
  Archive,
  RefreshCw,
  PackageCheck,
  Truck,
  MapPin,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import BarcodeDisplay from '@/components/BarcodeDisplay';
import DataMatrixDisplay from '@/components/DataMatrixDisplay';
import DeliveryPaymentTechnicianControl from '@/components/DeliveryPaymentTechnicianControl';
import FinalRepairSummaryControl from '@/components/FinalRepairSummaryControl';
import LocalPickupTechnicianControl from '@/components/LocalPickupTechnicianControl';
import MaintenanceAlertControl from '@/components/MaintenanceAlertControl';
import OrderConsultationOverview from '@/components/OrderConsultationOverview';
import OrderHistoryAndCommentsPanel from '@/components/OrderHistoryAndCommentsPanel';
import OrderPinActionModal from '@/components/OrderPinActionModal';
import OrderReceiptAndWarranty from '@/components/OrderReceiptAndWarranty';
import PendingQuotesSection from '@/components/PendingQuotesSection';
import { MobileSegmentedTabs } from '@/components/MobileAppPrimitives';
import RepairPhotosTechnicianControl from '@/components/RepairPhotosTechnicianControl';
import TechnicianDiagnosticBuilder from '@/components/TechnicianDiagnosticBuilder';
import WarrantyScanBanner from '@/components/WarrantyScanBanner';
import {
  getBrowserNotificationPermission,
  getCurrentDevicePushSubscribed,
  getStoredQuoteAlertsEnabled,
  isIosBrowserNotInstalled,
  isPendingQuoteOrder,
  playNewQuoteChime,
  requestBrowserNotificationPermission,
  sendServerTestWebPush,
  setStoredQuoteAlertsEnabled,
  showNewQuoteBrowserNotification,
  showNotificationsActivatedTest,
  subscribeCurrentDeviceToWebPush,
  unsubscribeCurrentDeviceFromWebPush,
  type BrowserNotificationState,
} from '@/lib/quote-notifications';
import {
  SCAN_ORDER_FOUND_EVENT,
  emitScanErrorStrip,
} from '@/components/GlobalBarcodeScannerListener';
import { apiFetch } from '@/lib/api-client';
import { subscribeToOrdersSync } from '@/lib/live-sync';
import { isCanonicalOrderKey, isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import {
  ORDER_STAGES,
  getAdvanceStageButtonLabel,
  getCategoryLabel,
  getNextStage,
  getPreviousStage,
  getStageDefinition,
  getStageProgress,
} from '@/lib/stages';
import { DEFAULT_WORKSHOP_ADDRESS } from '@/lib/ups';
import {
  hasDeviceReachedWorkshop,
  isOrderWarrantyAndReceiptUnlocked,
  resolveOrderWarranty,
} from '@/lib/warranty';
import type {
  OrderStage,
  RepairOrder,
  ScanMethod,
  UserProfile,
  WorkshopAddress,
} from '@/types/snapfix';

function AdminWorkshopContent() {
  const searchParams = useSearchParams();
  const requestedOrderParam = searchParams.get('order');
  const requestedScanType = searchParams.get('scan');
  const { user, loading: authLoading } = useAuth();
  const { locale, t } = useLanguage();
  const isMaster = user?.role === 'MASTER_ADMIN' && user?.emailVerified !== false;
  const isTech = user?.role === 'TECHNICIAN' && user?.emailVerified !== false;
  const isStaff = isTech || isMaster || user?.role === 'ADMIN';

  const [orders, setOrders] = useState<RepairOrder[]>([]);
  const [technicians, setTechnicians] = useState<UserProfile[]>([]);
  const [workshopAddress, setWorkshopAddress] = useState<WorkshopAddress>(
    DEFAULT_WORKSHOP_ADDRESS
  );
  const [selectedOrder, setSelectedOrder] = useState<RepairOrder | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [warrantyHighlighted, setWarrantyHighlighted] = useState(false);
  const [showReceiptAndWarranty, setShowReceiptAndWarranty] = useState(false);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const autoScanTimerRef = useRef<number | null>(null);
  const lastScannedAtRef = useRef<number>(0);
  const lastVersionSigRef = useRef<string | null>(null);
  const workspacePanelRef = useRef<HTMLDivElement | null>(null);
  const knownQuoteNumbersRef = useRef<Set<string> | null>(null);

  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationState>('default');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [iosNeedsInstallHint, setIosNeedsInstallHint] = useState(false);
  const [recentIncomingQuotes, setRecentIncomingQuotes] = useState<RepairOrder[]>([]);
  const [claimingQuoteOrderNum, setClaimingQuoteOrderNum] = useState<string | null>(null);

  useEffect(() => {
    const perm = getBrowserNotificationPermission();
    const enabled = getStoredQuoteAlertsEnabled();
    setNotificationPermission(perm);
    setAlertsEnabled(enabled);
    setIosNeedsInstallHint(isIosBrowserNotInstalled());

    if (!isStaff) return;
    let active = true;
    void (async () => {
      const alreadySub = await getCurrentDevicePushSubscribed();
      if (!active) return;
      if (alreadySub) {
        setPushSubscribed(true);
        if (perm === 'granted' && enabled) {
          // Mantiene sincronizada la suscripción con la sesión del servidor
          await subscribeCurrentDeviceToWebPush();
        }
      } else if (perm === 'granted' && enabled) {
        const res = await subscribeCurrentDeviceToWebPush();
        if (active && res.ok) {
          setPushSubscribed(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isStaff]);

  const focusOrderInWorkspace = useCallback((order: RepairOrder) => {
    setSelectedOrder(order);
    setWarrantyHighlighted(false);
    setShowReceiptAndWarranty(false);
    setFeedback(null);
    setTimeout(() => {
      workspacePanelRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 40);
  }, []);

  const handleEnableBrowserNotifications = useCallback(async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const nextPerm = await requestBrowserNotificationPermission();
      setNotificationPermission(nextPerm);
      if (nextPerm === 'granted') {
        setAlertsEnabled(true);
        setStoredQuoteAlertsEnabled(true);
        const subRes = await subscribeCurrentDeviceToWebPush();
        if (subRes.ok) {
          setPushSubscribed(true);
          setPushNotice(
            t(
              'Listo: recibirás notificaciones en este dispositivo incluso con la app o el navegador cerrados.',
              'Ready: you will receive alerts on this device even when the app or browser is closed.'
            )
          );
          playNewQuoteChime();
          const testRes = await sendServerTestWebPush();
          if (!testRes.ok) {
            showNotificationsActivatedTest(locale);
          }
        } else {
          setPushNotice(subRes.error || null);
          playNewQuoteChime();
          showNotificationsActivatedTest(locale);
        }
      }
    } finally {
      setPushBusy(false);
    }
  }, [locale, t]);

  const handleToggleAlertsEnabled = useCallback(async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const next = !alertsEnabled;
      setAlertsEnabled(next);
      setStoredQuoteAlertsEnabled(next);
      if (next) {
        const subRes = await subscribeCurrentDeviceToWebPush();
        setPushSubscribed(subRes.ok);
        if (subRes.ok) {
          setPushNotice(
            t(
              'Push en segundo plano reactivado en este dispositivo.',
              'Background push re-enabled on this device.'
            )
          );
        }
      } else {
        await unsubscribeCurrentDeviceFromWebPush();
        setPushSubscribed(false);
        setPushNotice(
          t(
            'Push pausado en este dispositivo.',
            'Push paused on this device.'
          )
        );
      }
    } finally {
      setPushBusy(false);
    }
  }, [alertsEnabled, t]);

  const handleTestBrowserNotification = useCallback(async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      playNewQuoteChime();
      const testRes = await sendServerTestWebPush();
      if (testRes.ok) {
        setPushNotice(
          t(
            'Notificación Push real enviada a tu teléfono desde el servidor.',
            'Real background Push sent to your phone from the server.'
          )
        );
      } else {
        showNotificationsActivatedTest(locale);
      }
    } finally {
      setPushBusy(false);
    }
  }, [locale, t]);
  const [scanInput, setScanInput] = useState('');
  const [claimFilter, setClaimFilter] = useState<'ALL' | 'AVAILABLE' | 'CLAIMED'>('ALL');
  const [stageFilter, setStageFilter] = useState<OrderStage | 'ALL'>('ALL');
  const [mobileWorkshopTab, setMobileWorkshopTab] = useState<'quotes' | 'queue' | 'workspace'>('queue');

  const [selectedTechId, setSelectedTechId] = useState('');
  const [claimingOrAssigning, setClaimingOrAssigning] = useState(false);
  const [claimingOrderNum, setClaimingOrderNum] = useState<string | null>(null);

  const [noteInput, setNoteInput] = useState('');
  const [finalPriceInput, setFinalPriceInput] = useState('');
  const [techNotesInput, setTechNotesInput] = useState('');
  const [updating, setUpdating] = useState(false);
  const [pinModal, setPinModal] = useState<{
    order: RepairOrder;
    mode: 'edit' | 'delete' | 'archive';
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fetchOrders = useCallback(async () => {
    if (!isStaff) return;
    setLoadingOrders(true);
    try {
      const [ordersRes, techRes, addrRes] = await Promise.all([
        apiFetch<{ orders: RepairOrder[]; versionSig?: string }>('/api/orders?scope=all'),
        isMaster
          ? apiFetch<{ technicians: UserProfile[] }>('/api/master-admin/technicians').catch(
              () => ({ technicians: [] as UserProfile[] })
            )
          : Promise.resolve({ technicians: [] as UserProfile[] }),
        apiFetch<{ address: WorkshopAddress }>('/api/workshop-address').catch(() => ({
          address: DEFAULT_WORKSHOP_ADDRESS,
        })),
      ]);
      lastVersionSigRef.current = ordersRes.versionSig ?? null;
      if (addrRes.address) {
        setWorkshopAddress(addrRes.address);
      }
      const normalizedReq = requestedOrderParam ? normalizeOrderKey(requestedOrderParam) : '';
      const isWarrantyParam =
        requestedScanType === 'warranty' || (normalizedReq ? isWarrantyKey(normalizedReq) : false);

      setOrders((prev) => {
        const base = ordersRes.orders;
        if (isWarrantyParam && normalizedReq && prev.length > 0) {
          const scanned = prev.find(
            (o) =>
              o.warranty?.warrantyCode === normalizedReq ||
              o.orderNumber === normalizedReq.replace(/^WAR-/, 'SFX-')
          );
          if (scanned && !base.some((o) => o.orderNumber === scanned.orderNumber)) {
            return [scanned, ...base];
          }
        }
        return base;
      });
      // Registra las cotizaciones ya existentes al cargar la página para notificar solo las NUEVAS que entren
      if (knownQuoteNumbersRef.current === null) {
        knownQuoteNumbersRef.current = new Set(
          ordersRes.orders.filter(isPendingQuoteOrder).map((o) => o.orderNumber)
        );
      }

      if (isMaster) {
        setTechnicians(techRes.technicians);
      }
      const initialWorkshopOrders = ordersRes.orders.filter((o) => !isPendingQuoteOrder(o));
      setSelectedOrder((prev) => {
        if (!prev) return initialWorkshopOrders[0] ?? ordersRes.orders[0] ?? null;
        const match = ordersRes.orders.find((o) => o.orderNumber === prev.orderNumber);
        if (match) return match;
        if (isWarrantyParam) return prev;
        return initialWorkshopOrders[0] ?? ordersRes.orders[0] ?? null;
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('Error al cargar órdenes del taller.', 'Failed to load workshop orders.'),
      });
    } finally {
      setLoadingOrders(false);
    }
  }, [isMaster, isStaff, requestedOrderParam, requestedScanType, t]);

  const silentRefreshOrders = useCallback(async () => {
    if (!isStaff) return;
    try {
      const sinceParam =
        lastVersionSigRef.current !== null
          ? `&sinceSig=${encodeURIComponent(lastVersionSigRef.current)}`
          : '';
      const ordersRes = await apiFetch<{
        unchanged?: boolean;
        orders?: RepairOrder[];
        versionSig?: string;
      }>(`/api/orders?scope=all${sinceParam}`);
      if (ordersRes.unchanged || !ordersRes.orders) return;
      lastVersionSigRef.current = ordersRes.versionSig ?? null;
      const nextOrders = ordersRes.orders;

      // Detecta nuevas cotizaciones online entrantes y dispara notificación del navegador + aviso en vivo
      const nextPendingQuotes = nextOrders.filter(isPendingQuoteOrder);
      if (knownQuoteNumbersRef.current === null) {
        knownQuoteNumbersRef.current = new Set(nextPendingQuotes.map((o) => o.orderNumber));
      } else {
        const newlyArrived = nextPendingQuotes.filter(
          (o) =>
            o.evaluationStatus === 'PENDING_EVALUATION' &&
            !knownQuoteNumbersRef.current!.has(o.orderNumber)
        );
        for (const q of nextPendingQuotes) {
          knownQuoteNumbersRef.current.add(q.orderNumber);
        }
        if (newlyArrived.length > 0) {
          setRecentIncomingQuotes((prev) => {
            const existingNums = new Set(prev.map((x) => x.orderNumber));
            const uniqueNew = newlyArrived.filter((x) => !existingNums.has(x.orderNumber));
            return [...uniqueNew, ...prev].slice(0, 5);
          });
          if (alertsEnabled) {
            playNewQuoteChime();
            for (const q of newlyArrived) {
              showNewQuoteBrowserNotification(q, locale, () => {
                setRecentIncomingQuotes((prev) =>
                  prev.filter((item) => item.orderNumber !== q.orderNumber)
                );
                focusOrderInWorkspace(q);
              });
            }
          }
        }
      }

      setOrders(nextOrders);
      const nextWorkshopOrders = nextOrders.filter((o) => !isPendingQuoteOrder(o));
      setSelectedOrder((prev) => {
        if (!prev) return nextWorkshopOrders[0] ?? nextOrders[0] ?? null;
        const match = nextOrders.find((o) => o.orderNumber === prev.orderNumber);
        if (match) {
          return match.updatedAt === prev.updatedAt ? prev : match;
        }
        const isOtherTechConsult = Boolean(
          isTech && prev.assignedTechnicianId && prev.assignedTechnicianId !== user?.id
        );
        return prev.archived || isOtherTechConsult
          ? prev
          : (nextWorkshopOrders[0] ?? nextOrders[0] ?? null);
      });
    } catch {
      // ignora fallos transitorios en refresco silencioso
    }
  }, [alertsEnabled, focusOrderInWorkspace, isStaff, isTech, locale, user?.id]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!isStaff) return;
    return subscribeToOrdersSync({
      onSync: () => void silentRefreshOrders(),
      intervalMs: 4000,
    });
  }, [isStaff, silentRefreshOrders]);

  const pendingQuoteOrders = orders.filter(isPendingQuoteOrder);
  const workshopOrders = orders.filter((o) => !isPendingQuoteOrder(o));

  const filteredOrders = workshopOrders.filter((o) => {
    if (claimFilter === 'AVAILABLE' && o.assignedTechnicianId) return false;
    if (claimFilter === 'CLAIMED') {
      if (isTech) {
        if (o.assignedTechnicianId !== user?.id) return false;
      } else if (!o.assignedTechnicianId) {
        return false;
      }
    }
    if (stageFilter !== 'ALL' && o.currentStage !== stageFilter) return false;
    return true;
  });

  const isSelectedOtherTech = Boolean(
    isTech &&
      selectedOrder?.assignedTechnicianId &&
      selectedOrder.assignedTechnicianId !== user?.id
  );
  const isSelectedPendingQuote = Boolean(
    selectedOrder && isPendingQuoteOrder(selectedOrder)
  );

  const activeOrder =
    selectedOrder &&
    (selectedOrder.archived ||
      isSelectedOtherTech ||
      isSelectedPendingQuote ||
      filteredOrders.some((o) => o.orderNumber === selectedOrder.orderNumber))
      ? selectedOrder
      : filteredOrders[0] ?? pendingQuoteOrders[0] ?? null;

  const isConsultationOnly = Boolean(
    isTech &&
      activeOrder &&
      activeOrder.assignedTechnicianId &&
      activeOrder.assignedTechnicianId !== user?.id
  );

  // Refresco silencioso para órdenes abiertas en modo consulta (asignadas a otro técnico o archivadas)
  useEffect(() => {
    if (!isStaff || !selectedOrder) return;
    if (!selectedOrder.archived && !isSelectedOtherTech) return;
    const orderKey = selectedOrder.orderNumber;
    const currentUpdatedAt = selectedOrder.updatedAt;
    return subscribeToOrdersSync({
      orderNumberFilter: orderKey,
      intervalMs: 4000,
      onSync: async () => {
        try {
          const res = await apiFetch<{ unchanged?: boolean; order?: RepairOrder }>(
            `/api/orders/${encodeURIComponent(orderKey)}?workshop=1&since=${encodeURIComponent(currentUpdatedAt)}`
          );
          if (!res.unchanged && res.order) {
            setSelectedOrder(res.order);
          }
        } catch {
          // ignora fallos transitorios en consulta
        }
      },
    });
  }, [isSelectedOtherTech, isStaff, selectedOrder]);

  useEffect(() => {
    if (activeOrder) {
      setSelectedTechId(activeOrder.assignedTechnicianId || '');
      setFinalPriceInput(
        activeOrder.quote.finalPriceUsd ? String(activeOrder.quote.finalPriceUsd) : ''
      );
      setTechNotesInput(activeOrder.diagnostic.technicianNotes || '');
    }
    // Solo reinicia los campos editables al cambiar a otra orden para no borrar lo que escribe el técnico
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrder?.orderNumber]);

  const applyUpdatedOrder = useCallback((updated: RepairOrder) => {
    lastVersionSigRef.current = null;
    setSelectedOrder(updated);
    if (updated.archived || updated.deliveryConfirmation?.confirmed) return;
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderNumber === updated.orderNumber);
      return exists
        ? prev.map((o) => (o.orderNumber === updated.orderNumber ? updated : o))
        : [updated, ...prev];
    });
  }, []);

  const removeOrderFromQueue = useCallback((orderNumber: string) => {
    lastVersionSigRef.current = null;
    setOrders((prev) => prev.filter((o) => o.orderNumber !== orderNumber));
    setSelectedOrder((prev) =>
      prev?.orderNumber === orderNumber ? null : prev
    );
  }, []);

  const handleBarcodeLookup = useCallback(
    async (code: string, via: ScanMethod = 'BARCODE_SCANNER') => {
      const cleaned = normalizeOrderKey(code);
      if (!cleaned) return;
      if (autoScanTimerRef.current) {
        window.clearTimeout(autoScanTimerRef.current);
        autoScanTimerRef.current = null;
      }
      setFeedback(null);

      try {
        const res = await apiFetch<{
          order: RepairOrder;
          lookupType?: 'ORDER' | 'WARRANTY';
        }>(`/api/orders/${encodeURIComponent(cleaned)}?workshop=1`);
        const isWarrantyScan =
          res.lookupType === 'WARRANTY' || isWarrantyKey(cleaned);
        const isOtherTechOrder = Boolean(
          isTech &&
            res.order.assignedTechnicianId &&
            res.order.assignedTechnicianId !== user?.id
        );
        if (res.order.archived || res.order.deliveryConfirmation?.confirmed) {
          // Mantiene las órdenes archivadas/finalizadas fuera de la cola activa, mostrando toda su información al consultarlas
          setSelectedOrder(res.order);
        } else {
          setClaimFilter('ALL');
          setStageFilter('ALL');
          applyUpdatedOrder(res.order);
        }
        setWarrantyHighlighted(isWarrantyScan);
        setScanInput(isWarrantyScan ? cleaned : res.order.orderNumber);
        setMobileWorkshopTab('workspace');
        setFeedback({
          type: 'success',
          text: isOtherTechOrder
            ? t(
                `Orden ${res.order.orderNumber} abierta en modo consulta (asignada a ${res.order.assignedTechnicianName || 'otro técnico'}). Solo lectura + comentarios al historial.`,
                `Order ${res.order.orderNumber} opened in read-only lookup mode (assigned to ${res.order.assignedTechnicianName || 'another technician'}). View full info + add history comments.`
              )
            : res.order.archived
              ? t(
                  `Orden ${res.order.orderNumber} encontrada en historial archivado${res.order.deliveryConfirmation?.confirmed ? ' (Recibida)' : ''} · Mostrando información completa.`,
                  `Order ${res.order.orderNumber} found in archived records${res.order.deliveryConfirmation?.confirmed ? ' (Received)' : ''} · Showing full information.`
                )
              : isWarrantyScan
                ? t(
                    `Garantía ${cleaned} verificada · Orden ${res.order.orderNumber} (${via === 'CAMERA_SCAN' ? 'Cámara' : 'Escáner'}).`,
                    `Warranty ${cleaned} verified · Order ${res.order.orderNumber} (${via === 'CAMERA_SCAN' ? 'Camera' : 'Scanner'}).`
                  )
                : t(
                    `Orden ${res.order.orderNumber} localizada (${via === 'CAMERA_SCAN' ? 'Cámara' : 'Escáner'}).`,
                    `Order ${res.order.orderNumber} located (${via === 'CAMERA_SCAN' ? 'Camera' : 'Scanner'}).`
                  ),
        });
        // Selecciona el texto para que un nuevo escaneo lo reemplace limpiamente sin concatenarse
        setTimeout(() => {
          if (document.activeElement === scanInputRef.current) {
            scanInputRef.current?.select();
          }
        }, 20);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '';
        const isOtherTech =
          errMsg.toLowerCase().includes('otro técnico') ||
          errMsg.toLowerCase().includes('another technician');
        const message = isOtherTech
          ? errMsg
          : isWarrantyKey(cleaned)
            ? t('Garantía / Orden no encontrada', 'Warranty / Order not found')
            : t('Orden no encontrada', 'Order not found');
        emitScanErrorStrip({ code: cleaned, message });
        setTimeout(() => {
          if (document.activeElement === scanInputRef.current) {
            scanInputRef.current?.select();
          }
        }, 20);
      }
    },
    [applyUpdatedOrder, isTech, t, user?.id]
  );

  // Al llegar desde otro apartado tras escanear un código (?order=SFX-YYYY-NNNNN o WAR-YYYY-NNNNN)
  useEffect(() => {
    if (!isStaff || !requestedOrderParam) return;
    const normalized = normalizeOrderKey(requestedOrderParam);
    if (!normalized) return;
    if (requestedScanType === 'warranty' || isWarrantyKey(normalized)) {
      setWarrantyHighlighted(true);
    }
    void handleBarcodeLookup(normalized, 'BARCODE_SCANNER');
  }, [isStaff, requestedOrderParam, requestedScanType, handleBarcodeLookup]);

  // Al escanear con lector láser 2D estando ya en /admin (sin necesidad de enfocar el input)
  useEffect(() => {
    const onGlobalScanned = (event: Event) => {
      const custom = event as CustomEvent<{
        order?: RepairOrder;
        code?: string;
        isWarrantyScan?: boolean;
      }>;
      if (!custom.detail?.order) return;
      const isWarrantyScan = Boolean(custom.detail.isWarrantyScan);
      const scannedCode = custom.detail.code || custom.detail.order.orderNumber;
      const isOtherTechOrder = Boolean(
        isTech &&
          custom.detail.order.assignedTechnicianId &&
          custom.detail.order.assignedTechnicianId !== user?.id
      );
      if (
        custom.detail.order.archived ||
        custom.detail.order.deliveryConfirmation?.confirmed
      ) {
        setSelectedOrder(custom.detail.order);
      } else {
        setClaimFilter('ALL');
        setStageFilter('ALL');
        applyUpdatedOrder(custom.detail.order);
      }
      setWarrantyHighlighted(isWarrantyScan);
      setScanInput(scannedCode);
      setFeedback({
        type: 'success',
        text: isOtherTechOrder
          ? t(
              `Orden ${custom.detail.order.orderNumber} abierta en modo consulta (asignada a ${custom.detail.order.assignedTechnicianName || 'otro técnico'}). Solo lectura + comentarios al historial.`,
              `Order ${custom.detail.order.orderNumber} opened in read-only lookup mode (assigned to ${custom.detail.order.assignedTechnicianName || 'another technician'}). View full info + add history comments.`
            )
          : isWarrantyScan
            ? t(
                `Código de garantía ${scannedCode} verificado automáticamente · Orden ${custom.detail.order.orderNumber}.`,
                `Warranty barcode ${scannedCode} automatically verified · Order ${custom.detail.order.orderNumber}.`
              )
            : t(
                `Orden ${custom.detail.order.orderNumber} localizada automáticamente por escáner.`,
                `Order ${custom.detail.order.orderNumber} automatically located by scanner.`
              ),
      });
    };

    window.addEventListener(SCAN_ORDER_FOUND_EVENT, onGlobalScanned);
    return () => {
      window.removeEventListener(SCAN_ORDER_FOUND_EVENT, onGlobalScanned);
      if (autoScanTimerRef.current) window.clearTimeout(autoScanTimerRef.current);
    };
  }, [applyUpdatedOrder, isTech, t, user?.id]);

  function handleScanInputChange(rawValue: string) {
    const now = Date.now();
    const isRapid = lastScannedAtRef.current > 0 && now - lastScannedAtRef.current <= 95;
    lastScannedAtRef.current = now;
    setScanInput(rawValue);

    if (autoScanTimerRef.current) {
      window.clearTimeout(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }

    const normalized = normalizeOrderKey(rawValue);
    // Si un escáner láser 2D sin Enter completa un SFX-YYYY-NNNNN rápido en el buscador, lo busca automáticamente
    if (isRapid && isCanonicalOrderKey(normalized)) {
      autoScanTimerRef.current = window.setTimeout(() => {
        void handleBarcodeLookup(normalized, 'BARCODE_SCANNER');
      }, 160);
    }
  }

  async function handleClaimOrder(order: RepairOrder) {
    setClaimingOrAssigning(true);
    setClaimingOrderNum(order.orderNumber);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/claim`,
        { method: 'POST' }
      );
      applyUpdatedOrder(res.order);
      setFeedback({
        type: 'success',
        text: t(
          `¡Orden ${res.order.orderNumber} reclamada! Ahora es exclusiva de tu cola de trabajo.`,
          `Order ${res.order.orderNumber} claimed! It is now exclusively in your work queue.`
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo reclamar la orden.', 'Could not claim order.'),
      });
      await fetchOrders();
    } finally {
      setClaimingOrAssigning(false);
      setClaimingOrderNum(null);
    }
  }

  async function handleMasterAssign(
    technicianId: string | null,
    targetOrder: RepairOrder | null = selectedOrder
  ) {
    if (!targetOrder) return;
    setClaimingOrAssigning(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(targetOrder.orderNumber)}/assign`,
        {
          method: 'PATCH',
          body: JSON.stringify({ technicianId }),
        }
      );
      applyUpdatedOrder(res.order);
      setFeedback({
        type: 'success',
        text: res.order.assignedTechnicianName
          ? t(
              `Orden ${res.order.orderNumber} asignada exclusivamente a ${res.order.assignedTechnicianName}.`,
              `Order ${res.order.orderNumber} assigned exclusively to ${res.order.assignedTechnicianName}.`
            )
          : t(
              `Orden ${res.order.orderNumber} desasignada y marcada como Disponible.`,
              `Order ${res.order.orderNumber} unassigned and marked as Available.`
            ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar la asignación.', 'Could not update assignment.'),
      });
    } finally {
      setClaimingOrAssigning(false);
    }
  }

  async function handleUpdateStage(
    targetStage: OrderStage,
    scannedVia: ScanMethod = 'BARCODE_SCANNER',
    targetOrder: RepairOrder | null = selectedOrder,
    isStepBack = false
  ) {
    if (!targetOrder) return;
    setUpdating(true);
    setFeedback(null);
    try {
      const parsedPrice = finalPriceInput.trim()
        ? Number(finalPriceInput.trim())
        : undefined;
      const payload = isStepBack
        ? {
            nextStage: targetStage,
            scannedVia,
          }
        : {
            nextStage: targetStage,
            note: noteInput.trim() || undefined,
            scannedVia,
            finalPriceUsd: parsedPrice && parsedPrice > 0 ? parsedPrice : undefined,
            technicianNotes: techNotesInput.trim() || undefined,
          };
      const res = await apiFetch<{
        order: RepairOrder;
        deliveryEmailSent?: boolean;
      }>(
        `/api/orders/${encodeURIComponent(targetOrder.orderNumber)}/stage`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );

      applyUpdatedOrder(res.order);
      if (!isStepBack) {
        setNoteInput('');
      }
      const stageDef = getStageDefinition(targetStage, res.order.fulfillmentMethod);
      const stageLabel = locale === 'en' ? stageDef.labelEn : stageDef.label;
      setFeedback({
        type: 'success',
        text: isStepBack
          ? t(
              `Orden ${res.order.orderNumber} regresada a la etapa anterior: "${stageLabel}".`,
              `Order ${res.order.orderNumber} reverted to previous stage: "${stageLabel}".`
            )
          : targetStage === 'READY_OR_SHIPPED' && res.deliveryEmailSent
            ? t(
                `Orden ${res.order.orderNumber} marcada como "${stageLabel}". Se envió correo al cliente para confirmar su recepción.`,
                `Order ${res.order.orderNumber} marked as "${stageLabel}". Confirmation email sent to client.`
              )
            : t(
                `Orden ${res.order.orderNumber} actualizada a: "${stageLabel}".`,
                `Order ${res.order.orderNumber} updated to: "${stageLabel}".`
              ),
      });
      scanInputRef.current?.focus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo cambiar la etapa.', 'Could not update stage.'),
      });
    } finally {
      setUpdating(false);
    }
  }

  function handleOrderDeliveryFinalized(updated: RepairOrder, message: string) {
    setOrders((prev) => prev.filter((o) => o.orderNumber !== updated.orderNumber));
    setSelectedOrder(updated);
    setFeedback({
      type: 'success',
      text: message,
    });
  }

  if (authLoading) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        {t('Verificando credenciales de taller...', 'Verifying workshop credentials...')}
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-2xl font-black text-slate-950">
          {t('Acceso Protegido con PIN — Portal Técnico', 'PIN Protected — Technician Portal')}
        </h1>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
          >
            <Wrench className="h-4 w-4" />
            {t('Ir al Acceso con PIN de 6 Dígitos', 'Go to 6-Digit PIN Login')}
          </Link>
        </div>
      </div>
    );
  }

  const availableOrdersCount = workshopOrders.filter((o) => !o.assignedTechnicianId).length;
  const claimedOrdersCount = isTech
    ? workshopOrders.filter((o) => o.assignedTechnicianId === user?.id).length
    : workshopOrders.filter((o) => Boolean(o.assignedTechnicianId)).length;

  const activeStageProgress = activeOrder
    ? getStageProgress(activeOrder.currentStage, activeOrder.fulfillmentMethod)
    : null;
  const isReadyForWorkshopStages = Boolean(
    activeOrder &&
      (!activeOrder.evaluationStatus ||
        activeOrder.evaluationStatus === 'FULFILLMENT_CONFIRMED')
  );
  const prevStageKey = activeOrder
    ? getPreviousStage(activeOrder.currentStage, activeOrder.fulfillmentMethod)
    : null;
  const prevStageDef =
    prevStageKey && activeOrder
      ? getStageDefinition(prevStageKey, activeOrder.fulfillmentMethod)
      : null;
  const canUndoLocalPickupReturn = Boolean(
    activeOrder &&
      activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
      activeOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
      activeOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' &&
      activeOrder.localPickup?.devicePickedUp
  );
  const nextStageKey = activeOrder
    ? getNextStage(activeOrder.currentStage, activeOrder.fulfillmentMethod)
    : null;
  const nextStageDef =
    nextStageKey && activeOrder
      ? getStageDefinition(nextStageKey, activeOrder.fulfillmentMethod)
      : null;
  const missingRepairPhotosForNextStage = Boolean(
    activeOrder &&
      nextStageKey === 'REPAIR_COMPLETED_QA' &&
      (!activeOrder.repairPhotos?.beforePhoto || !activeOrder.repairPhotos?.afterPhoto)
  );
  const isSelectedClaimed = Boolean(activeOrder?.assignedTechnicianId);
  const canTechEditSelected = !isTech || activeOrder?.assignedTechnicianId === user?.id;

  const readyOrShippedCount = workshopOrders.filter(
    (o) => o.currentStage === 'READY_OR_SHIPPED'
  ).length;

  const kpis: Array<{
    key: string;
    label: string;
    value: number;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'ALL',
      label: t('Total Órdenes', 'Total Orders'),
      value: workshopOrders.length,
      active: claimFilter === 'ALL' && stageFilter === 'ALL',
      onClick: () => {
        setClaimFilter('ALL');
        setStageFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'AVAILABLE',
      label: t('Disponibles para Reclamar', 'Available to Claim'),
      value: availableOrdersCount,
      active: claimFilter === 'AVAILABLE' && stageFilter === 'ALL',
      onClick: () => {
        setClaimFilter('AVAILABLE');
        setStageFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'CLAIMED',
      label: isTech
        ? t('Reclamadas por Mí', 'Claimed by Me')
        : t('Reclamadas / Asignadas', 'Claimed / Assigned'),
      value: claimedOrdersCount,
      active: claimFilter === 'CLAIMED' && stageFilter === 'ALL',
      onClick: () => {
        setClaimFilter('CLAIMED');
        setStageFilter('ALL');
        setFeedback(null);
      },
    },
    {
      key: 'READY_OR_SHIPPED',
      label: t('Entrega / Pago', 'Delivery / Payment'),
      value: readyOrShippedCount,
      active: stageFilter === 'READY_OR_SHIPPED' && claimFilter === 'ALL',
      onClick: () => {
        setClaimFilter('ALL');
        setStageFilter('READY_OR_SHIPPED');
        setFeedback(null);
      },
    },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="hidden flex-wrap items-end justify-between gap-4 md:flex">
        <h1 className="text-3xl font-black tracking-tight text-slate-950">
          {t('Portal de Taller', 'Workshop Portal')}
        </h1>
      </div>

      {/* KPIs: 4 pastillas compactas en 1 fila en móvil (< 768px), 4 tarjetas en escritorio */}
      <div className="grid grid-cols-4 gap-1.5 md:gap-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.key}
            type="button"
            onClick={() => {
              kpi.onClick();
              setMobileWorkshopTab('queue');
            }}
            aria-pressed={kpi.active}
            className={`cursor-pointer rounded-2xl border p-2.5 text-center shadow-kickoff transition md:p-4 md:text-left ${
              kpi.active
                ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/25'
                : 'border-slate-200 bg-white hover:border-snap-green/70 hover:shadow-kickoff-hover'
            }`}
          >
            <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400 md:text-[11px]">
              {kpi.label}
            </p>
            <p className="mt-0.5 text-lg font-black text-slate-950 md:mt-1 md:text-2xl">
              {kpi.value}
            </p>
          </button>
        ))}
      </div>

      {/* Pestañas nativas de Taller SOLO en teléfono (< 768px) para evitar scroll infinito */}
      <MobileSegmentedTabs
        activeKey={mobileWorkshopTab}
        onChange={setMobileWorkshopTab}
        tabs={[
          {
            key: 'quotes',
            label: t('Cotizar', 'Quotes'),
            count: pendingQuoteOrders.length,
            highlight: pendingQuoteOrders.some((q) => q.evaluationStatus === 'PENDING_EVALUATION'),
          },
          {
            key: 'queue',
            label: t('Cola', 'Queue'),
            count: workshopOrders.length,
          },
          {
            key: 'workspace',
            label: activeOrder ? activeOrder.orderNumber.slice(-5) : t('Orden', 'Order'),
          },
        ]}
      />

      {/* Sección grande de Cotizaciones Pendientes (pestaña 'quotes' en móvil, siempre visible en PC) */}
      <div className={mobileWorkshopTab === 'quotes' ? 'block' : 'hidden md:block'}>
        <PendingQuotesSection
          quotes={pendingQuoteOrders}
          loading={loadingOrders}
          selectedOrderNumber={activeOrder?.orderNumber}
          isTech={isTech}
          currentUserId={user?.id}
          claimingOrderNumber={claimingQuoteOrderNum}
          notificationPermission={notificationPermission}
          alertsEnabled={alertsEnabled}
          pushSubscribed={pushSubscribed}
          pushBusy={pushBusy}
          pushNotice={pushNotice}
          iosNeedsInstallHint={iosNeedsInstallHint}
          recentIncomingQuotes={recentIncomingQuotes}
          onEnableNotifications={() => void handleEnableBrowserNotifications()}
          onToggleAlertsEnabled={() => void handleToggleAlertsEnabled()}
          onTestNotification={() => void handleTestBrowserNotification()}
          onDismissIncoming={(orderNum) =>
            setRecentIncomingQuotes((prev) =>
              prev.filter((item) => item.orderNumber !== orderNum)
            )
          }
          onSelectQuote={(quoteOrder) => {
            setMobileWorkshopTab('workspace');
            focusOrderInWorkspace(quoteOrder);
          }}
          onClaimAndOpenQuote={(quoteOrder) => {
            void (async () => {
              setClaimingQuoteOrderNum(quoteOrder.orderNumber);
              try {
                await handleClaimOrder(quoteOrder);
                setMobileWorkshopTab('workspace');
                setTimeout(() => {
                  workspacePanelRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }, 60);
              } finally {
                setClaimingQuoteOrderNum(null);
              }
            })();
          }}
        />
      </div>

      <div className="rounded-2xl border-2 border-snap-green bg-snap-green-soft/50 p-3 md:rounded-3xl md:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleBarcodeLookup(scanInput, 'BARCODE_SCANNER');
          }}
          className="flex flex-row gap-2 md:gap-3"
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-snap-green-dark md:left-4 md:top-3.5 md:h-5 md:w-5" />
            <input
              ref={scanInputRef}
              type="text"
              data-barcode-scan-input="true"
              value={scanInput}
              onChange={(e) => handleScanInputChange(e.target.value)}
              placeholder={t(
                'Buscar o escanear SFX-..., WAR-... o UPS...',
                'Search or scan SFX-..., WAR-..., or UPS...'
              )}
              className="w-full rounded-xl border border-snap-green-border bg-white py-2.5 pl-10 pr-9 font-mono text-xs uppercase text-slate-950 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/30 md:rounded-2xl md:py-3.5 md:pl-12 md:pr-10 md:text-sm"
            />
            {scanInput && (
              <button
                type="button"
                onClick={() => {
                  setScanInput('');
                  scanInputRef.current?.focus();
                }}
                aria-label={t('Limpiar búsqueda', 'Clear search')}
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 md:right-3 md:top-3"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2.5 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 md:gap-2 md:rounded-2xl md:px-6 md:py-3.5 md:text-sm"
          >
            <Search className="h-4 w-4" />
            <span className="hidden sm:inline">{t('Cargar Orden', 'Load Order')}</span>
          </button>
        </form>

        {feedback && (
          <div
            className={`mt-3 rounded-xl px-4 py-2.5 text-xs font-bold ${
              feedback.type === 'success'
                ? 'bg-white text-snap-green-deep ring-1 ring-snap-green-border'
                : 'bg-red-50 text-red-700 ring-1 ring-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div
          className={`${
            mobileWorkshopTab === 'queue' ? 'block' : 'hidden md:block'
          } space-y-3 lg:col-span-5`}
        >
          {/* Filtro rápido Disponible / Reclamada */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setClaimFilter('ALL')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                claimFilter === 'ALL'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              {t('Todas', 'All')} ({workshopOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setClaimFilter('AVAILABLE')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                claimFilter === 'AVAILABLE'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {t('Disponibles', 'Available')} ({availableOrdersCount})
            </button>
            <button
              type="button"
              onClick={() => setClaimFilter('CLAIMED')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                claimFilter === 'CLAIMED'
                  ? 'bg-slate-950 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              {isTech ? t('Mis Reclamadas', 'My Claimed') : t('Reclamadas', 'Claimed')} ({claimedOrdersCount})
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              {t('Cola del Taller · Órdenes Recibidas', 'Workshop Queue · Received Orders')} ({filteredOrders.length})
            </p>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as OrderStage | 'ALL')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-snap-green"
            >
              <option value="ALL">{t('Todas las etapas', 'All stages')}</option>
              {ORDER_STAGES.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.stepNumber}. {locale === 'en' ? st.shortLabelEn : st.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            {loadingOrders ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                {t('Cargando órdenes...', 'Loading orders...')}
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                {t(
                  'No hay órdenes en esta vista por el momento.',
                  'There are no orders in this view right now.'
                )}
              </div>
            ) : (
              filteredOrders.map((item) => {
                const active = activeOrder?.orderNumber === item.orderNumber;
                const itemProgress = getStageProgress(item.currentStage, item.fulfillmentMethod);
                const stageDef = itemProgress.stageDef;
                const claimed = Boolean(item.assignedTechnicianId);
                return (
                  <div
                    key={item.orderNumber}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedOrder(item);
                      setWarrantyHighlighted(false);
                      setShowReceiptAndWarranty(false);
                      setFeedback(null);
                      setMobileWorkshopTab('workspace');
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedOrder(item);
                        setWarrantyHighlighted(false);
                        setShowReceiptAndWarranty(false);
                        setFeedback(null);
                        setMobileWorkshopTab('workspace');
                      }
                    }}
                    className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-snap-green bg-snap-green-soft/60 ring-2 ring-snap-green/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-slate-950">
                        {item.orderNumber}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-snap-green-dark ring-1 ring-slate-200">
                        {t('Etapa', 'Stage')} {itemProgress.stepNumber}/{itemProgress.total}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-slate-950">
                      {item.device.brand} {item.device.model}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.customerName} ·{' '}
                      {locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel}
                    </p>
                    <div className="mt-2.5 flex items-end justify-between gap-2">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.evaluationStatus === 'PENDING_EVALUATION' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <Wrench className="h-3 w-3" />
                              {t('Evaluación Pendiente', 'Pending Evaluation')}
                            </span>
                          )}
                          {item.evaluationStatus === 'EVALUATION_APPROVED' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2.5 py-0.5 text-[10px] font-extrabold text-snap-green-deep">
                              <Clock className="h-3 w-3" />
                              {t('Esperando Oferta Cliente', 'Awaiting Client Decision')}
                            </span>
                          )}
                          {item.localPickup?.status === 'AWAITING_TECH_QUOTE' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <DollarSign className="h-3 w-3" />
                              {t('Tarifa Local Pendiente', 'Local Pickup Fee Needed')}
                            </span>
                          )}
                          {item.orderKind === 'RECURRING_MAINTENANCE' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <RefreshCw className="h-3 w-3" />
                              {t('Mantenimiento Recurrente', 'Recurring Maintenance')}
                            </span>
                          )}
                          {claimed ? (
                            <>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                  isTech && item.assignedTechnicianId !== user?.id
                                    ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-200'
                                    : 'bg-snap-green-soft text-snap-green-deep'
                                }`}
                              >
                                <UserCheck className="h-3 w-3" />
                                {item.assignedTechnicianId === user?.id
                                  ? t('Reclamada · Tuya', 'Claimed · Yours')
                                  : `${t('Reclamada:', 'Claimed:')} ${item.assignedTechnicianName}`}
                              </span>
                              {isTech && item.assignedTechnicianId !== user?.id && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {t('Solo consulta', 'Read-only')}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                              <Clock className="h-3 w-3" />
                              {t('Disponible', 'Available')}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              item.fulfillmentMethod === 'UPS_SHIPPING' &&
                              item.upsDispatch?.trackingNumber
                                ? 'bg-snap-green-soft text-snap-green-deep'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.fulfillmentMethod === 'UPS_SHIPPING' ? (
                              <>
                                <Truck className="h-3 w-3 text-snap-green-dark" />
                                {item.upsDispatch?.trackingNumber
                                  ? t('UPS · Enviado', 'UPS · Shipped')
                                  : t('Envío UPS', 'UPS Shipping')}
                              </>
                            ) : item.fulfillmentMethod === 'LOCAL_PICKUP' ? (
                              <>
                                <MapPin className="h-3 w-3 text-snap-green-dark" />
                                {t('Retiro Local', 'Local Pickup')}
                              </>
                            ) : (
                              <>
                                <Wrench className="h-3 w-3 text-snap-green-dark" />
                                {t('Visita en Taller', 'Workshop Visit')}
                              </>
                            )}
                          </span>
                        </div>

                        {/* Acciones rápidas en cada orden de la cola (ocultas en órdenes de otros técnicos) */}
                        {!(isTech && item.assignedTechnicianId && item.assignedTechnicianId !== user?.id) && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="flex flex-wrap items-center gap-1"
                          >
                            <button
                              type="button"
                              onClick={() => setPinModal({ order: item, mode: 'edit' })}
                              title={t(
                                'Modificar orden (requiere PIN Admin Máster)',
                                'Edit order (requires Master Admin PIN)'
                              )}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                            >
                              <Pencil className="h-3 w-3" />
                              {t('Modificar', 'Edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPinModal({ order: item, mode: 'archive' })}
                              title={t(
                                'Archivar orden (requiere PIN Admin Máster)',
                                'Archive order (requires Master Admin PIN)'
                              )}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:border-slate-900"
                            >
                              <Archive className="h-3 w-3" />
                              {t('Archivar', 'Archive')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPinModal({ order: item, mode: 'delete' })}
                              title={t(
                                'Eliminar orden (requiere PIN Admin Máster)',
                                'Delete order (requires Master Admin PIN)'
                              )}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                            >
                              <Trash2 className="h-3 w-3" />
                              {t('Eliminar', 'Delete')}
                            </button>
                          </div>
                        )}
                      </div>

                      {!claimed && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="shrink-0"
                        >
                          <button
                            type="button"
                            disabled={claimingOrAssigning}
                            onClick={() => void handleClaimOrder(item)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                          >
                            <Hand className="h-3.5 w-3.5" />
                            {claimingOrderNum === item.orderNumber
                              ? t('Reclamando...', 'Claiming...')
                              : t('Reclamar', 'Claim')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div
          ref={workspacePanelRef}
          id="workshop-order-workspace"
          className={`${
            mobileWorkshopTab === 'workspace' ? 'block' : 'hidden md:block'
          } lg:col-span-7`}
        >
          {/* Barra compacta de retorno SOLO en teléfono (< 768px) */}
          <div className="mb-3 flex items-center justify-between gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setMobileWorkshopTab('queue')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 shadow-sm active:scale-95"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-snap-green-dark" />
              {t('Volver a Cola', 'Back to Queue')}
            </button>
            {activeOrder && (
              <span className="font-mono text-xs font-black text-slate-500">
                {activeOrder.orderNumber}
              </span>
            )}
          </div>
          {!activeOrder ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center text-sm text-slate-500">
              {t(
                'No hay órdenes en esta categoría. Selecciona otro cuadro o escanea un código de barras.',
                'No orders in this category. Select another card or scan a barcode.'
              )}
            </div>
          ) : (
            <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff">
              {isConsultationOnly && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-sky-300 bg-sky-50 px-4 py-3 text-xs">
                  <div className="space-y-0.5 text-sky-950">
                    <p className="font-black">
                      {t(
                        `Modo Consulta (Solo lectura) · Orden asignada a ${activeOrder.assignedTechnicianName || 'otro técnico'}`,
                        `Lookup Mode (Read-Only) · Order assigned to ${activeOrder.assignedTechnicianName || 'another technician'}`
                      )}
                    </p>
                    <p className="text-[11px] font-semibold text-sky-800">
                      {t(
                        'Puedes consultar toda la información para ayudar al cliente y añadir comentarios extras al historial. No puedes hacer cambios en esta orden.',
                        'You can view all order information to assist the client and add extra comments to the history. You cannot modify this order.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(filteredOrders[0] ?? null)}
                    className="shrink-0 rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-[11px] font-extrabold text-sky-900 transition hover:border-sky-700"
                  >
                    {t('Cerrar consulta', 'Close lookup')}
                  </button>
                </div>
              )}

              {activeOrder.archived && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-snap-green-border bg-snap-green-soft/60 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 font-extrabold text-snap-green-deep">
                    <PackageCheck className="h-4 w-4 shrink-0" />
                    <span>
                      {activeOrder.deliveryConfirmation?.confirmed
                        ? t(
                            `Orden Recibida y Archivada · Confirmada por ${activeOrder.deliveryConfirmation.confirmedByName || activeOrder.customerName}`,
                            `Received & Archived Order · Confirmed by ${activeOrder.deliveryConfirmation.confirmedByName || activeOrder.customerName}`
                          )
                        : t(
                            'Orden Archivada · Consulta completa por número / código de barras',
                            'Archived Order · Full lookup via order number / barcode'
                          )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(filteredOrders[0] ?? null)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-slate-900"
                  >
                    {t('Cerrar consulta', 'Close lookup')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                      {activeOrder.orderNumber}
                    </span>
                    {activeOrder.orderKind === 'RECURRING_MAINTENANCE' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t('Mantenimiento Recurrente', 'Recurring Maintenance')}
                        {activeOrder.parentOrderNumber
                          ? ` · ${activeOrder.parentOrderNumber}`
                          : ''}
                      </span>
                    )}
                    <span className="rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
                      {getCategoryLabel(activeOrder.device.category, locale)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                        activeOrder.fulfillmentMethod === 'UPS_SHIPPING' &&
                        activeOrder.upsDispatch?.trackingNumber
                          ? 'bg-snap-green-soft text-snap-green-deep'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {activeOrder.fulfillmentMethod === 'UPS_SHIPPING' ? (
                        <>
                          <Truck className="h-3.5 w-3.5 text-snap-green-dark" />
                          {activeOrder.upsDispatch?.trackingNumber
                            ? `${t('Paquete Enviado · UPS', 'Package Shipped · UPS')} · ${activeOrder.upsDispatch.trackingNumber}`
                            : `${t('Envío UPS · Pendiente de envío', 'UPS Shipping · Pending drop-off')}${
                                activeOrder.shippingLabel?.upsTrackingNumber
                                  ? ` · ${activeOrder.shippingLabel.upsTrackingNumber}`
                                  : ''
                              }`}
                        </>
                      ) : activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' ? (
                        <>
                          <MapPin className="h-3.5 w-3.5 text-snap-green-dark" />
                          {t('Retiro y Entrega Local', 'Local Pickup & Delivery')}
                        </>
                      ) : (
                        <>
                          <Wrench className="h-3.5 w-3.5 text-snap-green-dark" />
                          {t('Visita en el Taller', 'Workshop Visit')}
                        </>
                      )}
                    </span>
                    {isSelectedClaimed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-extrabold text-snap-green-deep">
                        <UserCheck className="h-3.5 w-3.5" />
                        {t('Reclamada', 'Claimed')} · {activeOrder.assignedTechnicianName}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-800">
                        <Clock className="h-3.5 w-3.5" />
                        {t('Disponible', 'Available')}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-2xl font-black text-slate-950">
                    {activeOrder.device.brand} {activeOrder.device.model}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('Cliente:', 'Client:')} {activeOrder.customerName}
                    {activeOrder.customerEmail ? ` (${activeOrder.customerEmail})` : ''}
                    {activeOrder.customerPhone ? ` · ${activeOrder.customerPhone}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isConsultationOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setPinModal({ order: activeOrder, mode: 'edit' })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-snap-green"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {t('Modificar', 'Edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPinModal({ order: activeOrder, mode: 'archive' })
                        }
                        title={t(
                          'Archivar orden (requiere PIN Admin Máster)',
                          'Archive order (requires Master Admin PIN)'
                        )}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-slate-900"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {t('Archivar', 'Archive')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPinModal({ order: activeOrder, mode: 'delete' })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('Eliminar', 'Delete')}
                      </button>
                    </>
                  )}
                  {(isOrderWarrantyAndReceiptUnlocked(activeOrder) || warrantyHighlighted) && (
                    <button
                      type="button"
                      onClick={() => setShowReceiptAndWarranty((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                        showReceiptAndWarranty
                          ? 'border-snap-green bg-snap-green text-slate-950'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-snap-green'
                      }`}
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      {showReceiptAndWarranty
                        ? t('Ocultar Recibo / Garantía', 'Hide Receipt / Warranty')
                        : t('Recibo y Garantía', 'Receipt & Warranty')}
                    </button>
                  )}
                  <Link
                    href={`/track/${encodeURIComponent(activeOrder.orderNumber)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-slate-900"
                  >
                    {t('Vista Cliente', 'Client View')}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {/* Estado de Garantía Asignada y Estado de la Orden (se resalta al escanear código WAR-...) */}
              <WarrantyScanBanner
                order={activeOrder}
                highlighted={warrantyHighlighted}
              />

              {showReceiptAndWarranty &&
                (isOrderWarrantyAndReceiptUnlocked(activeOrder) || warrantyHighlighted) && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    <OrderReceiptAndWarranty
                      order={activeOrder}
                      workshopAddress={workshopAddress}
                    />
                  </div>
                )}

              {/* Control de Asignación (Admin Máster) */}
              {isMaster && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      {t('Control de Asignación (Admin Máster)', 'Assignment Control (Master Admin)')}
                    </p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        isSelectedClaimed
                          ? 'bg-snap-green-soft text-snap-green-deep'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isSelectedClaimed
                        ? `${t('Reclamada:', 'Claimed:')} ${activeOrder.assignedTechnicianName}`
                        : t('Disponible', 'Available')}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <select
                      value={selectedTechId}
                      onChange={(e) => setSelectedTechId(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
                    >
                      <option value="">
                        {t('— Selecciona un técnico —', '— Select a technician —')}
                      </option>
                      {technicians.map((tech) => (
                        <option
                          key={tech.id}
                          value={tech.id}
                          disabled={tech.isActive === false}
                        >
                          {tech.name}
                          {tech.specialty ? ` · ${tech.specialty}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={claimingOrAssigning || !selectedTechId}
                      onClick={() => void handleMasterAssign(selectedTechId, activeOrder)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-50"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {t('Asignar', 'Assign')}
                    </button>
                    {isSelectedClaimed && (
                      <button
                        type="button"
                        disabled={claimingOrAssigning}
                        onClick={() => void handleMasterAssign(null, activeOrder)}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-extrabold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        {t('Desasignar', 'Unassign')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Ficha Completa de Consulta (automáticamente abierta cuando un técnico consulta una orden de otro técnico) */}
              <OrderConsultationOverview
                key={`overview-${activeOrder.orderNumber}-${isConsultationOnly ? 'ro' : 'rw'}`}
                order={activeOrder}
                workshopAddress={workshopAddress}
                defaultExpanded={isConsultationOnly}
              />

              {isConsultationOnly ? (
                /* En Modo Consulta (Solo lectura): muestra el historial completo y permite únicamente añadir comentarios extras */
                <OrderHistoryAndCommentsPanel
                  order={activeOrder}
                  isConsultationOnly
                  onOrderUpdated={(updated, message) => {
                    applyUpdatedOrder(updated);
                    if (message) {
                      setFeedback({ type: 'success', text: message });
                    }
                  }}
                />
              ) : (
                <>
                  {/* Control de Retiro y Entrega Local (Direcciones + Tarifa + Aceptación Mutua) */}
              <LocalPickupTechnicianControl
                order={activeOrder}
                workshopAddress={workshopAddress}
                disabled={!canTechEditSelected}
                onOrderUpdated={(updated, message) => {
                  applyUpdatedOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              {/* Constructor de Diagnóstico Técnico (4, 5 o los pasos necesarios + Precio Final) */}
              <TechnicianDiagnosticBuilder
                order={activeOrder}
                disabled={!canTechEditSelected}
                onOrderUpdated={(updated, message) => {
                  applyUpdatedOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              {/* Control secuencial de etapas del taller (solo cuando evaluación y entrega fueron confirmadas) */}
              {isReadyForWorkshopStages ? (
                <>
                  <div className="rounded-2xl border border-snap-green bg-slate-50 p-4">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                          {t('Etapa Actual', 'Current Stage')} (
                          {activeStageProgress?.stepNumber ?? 1}/{activeStageProgress?.total ?? 6})
                        </p>
                        <p className="text-base font-extrabold text-slate-950">
                          {locale === 'en'
                            ? (activeStageProgress?.stageDef.labelEn ?? '')
                            : (activeStageProgress?.stageDef.label ?? '')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!activeOrder.deliveryConfirmation?.confirmed &&
                          (canUndoLocalPickupReturn || prevStageKey) && (
                            <button
                              type="button"
                              disabled={updating || !canTechEditSelected}
                              title={
                                canUndoLocalPickupReturn
                                  ? t(
                                      'Volver a 2.1 Ida a recoger',
                                      'Return to 2.1 Outbound pickup'
                                    )
                                  : prevStageDef
                                    ? `${t('Volver a Etapa', 'Return to Stage')} ${prevStageDef.stepNumber}: ${locale === 'en' ? prevStageDef.labelEn : prevStageDef.label}`
                                    : undefined
                              }
                              onClick={async () => {
                                if (canUndoLocalPickupReturn) {
                                  setUpdating(true);
                                  setFeedback(null);
                                  try {
                                    const res = await apiFetch<{
                                      order: RepairOrder;
                                      message: string;
                                    }>(
                                      `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}/local-pickup`,
                                      {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          action: 'TECHNICIAN_UNDO_DEVICE_PICKED_UP',
                                        }),
                                      }
                                    );
                                    applyUpdatedOrder(res.order);
                                    setFeedback({ type: 'success', text: res.message });
                                  } catch (err) {
                                    setFeedback({
                                      type: 'error',
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : t(
                                              'No se pudo regresar al paso anterior.',
                                              'Could not return to previous step.'
                                            ),
                                    });
                                  } finally {
                                    setUpdating(false);
                                  }
                                } else if (prevStageKey) {
                                  void handleUpdateStage(prevStageKey, 'MANUAL', activeOrder, true);
                                }
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-xs font-extrabold text-slate-800 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-50"
                            >
                              <ArrowLeft className="h-4 w-4 shrink-0" />
                              <span>{t('Paso anterior', 'Previous Step')}</span>
                            </button>
                          )}

                        {activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
                        activeOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
                        activeOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' &&
                        !activeOrder.localPickup?.devicePickedUp ? (
                          <button
                            type="button"
                            disabled={updating || !canTechEditSelected}
                            onClick={async () => {
                              setUpdating(true);
                              setFeedback(null);
                              try {
                                const res = await apiFetch<{
                                  order: RepairOrder;
                                  message: string;
                                }>(
                                  `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}/local-pickup`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      action: 'TECHNICIAN_DEVICE_PICKED_UP',
                                    }),
                                  }
                                );
                                applyUpdatedOrder(res.order);
                                setFeedback({ type: 'success', text: res.message });
                              } catch (err) {
                                setFeedback({
                                  type: 'error',
                                  text:
                                    err instanceof Error
                                      ? err.message
                                      : t(
                                          'No se pudo confirmar la recolección.',
                                          'Could not confirm device pickup.'
                                        ),
                                });
                              } finally {
                                setUpdating(false);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
                          >
                            <span>
                              {t(
                                'Confirmar Dispositivo Recogido · Regresar al Taller',
                                'Confirm Device Picked Up · Return to Workshop'
                              )}
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0" />
                          </button>
                        ) : nextStageKey && nextStageDef ? (
                          <button
                            type="button"
                            disabled={
                              updating ||
                              !canTechEditSelected ||
                              missingRepairPhotosForNextStage
                            }
                            onClick={() =>
                              void handleUpdateStage(nextStageKey, 'BARCODE_SCANNER', activeOrder)
                            }
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
                          >
                            {getAdvanceStageButtonLabel(
                              nextStageKey,
                              activeOrder.fulfillmentMethod,
                              locale
                            )}
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        ) : activeOrder.deliveryConfirmation?.confirmed ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950">
                            <PackageCheck className="h-4 w-4" />
                            {t('Entregado / Finalizado', 'Delivered / Completed')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canTechEditSelected}
                            onClick={() => {
                              document
                                .getElementById('delivery-payment-panel')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
                          >
                            <Receipt className="h-4 w-4" />
                            {t('Cobrar y Emitir Recibo', 'Collect Payment & Receipt')}
                          </button>
                        )}
                      </div>
                    </div>
                    {activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
                      activeOrder.currentStage === 'IN_TRANSIT_RECEIVED' &&
                      activeOrder.localPickup?.status === 'MUTUALLY_ACCEPTED' && (
                        <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                          {activeOrder.localPickup.devicePickedUp
                            ? t(
                                'Sub-etapa 2.2 (De regreso al taller): Cuando llegues al taller con el equipo, márcalo en Cola de Reparación (Etapa 3).',
                                'Sub-stage 2.2 (Returning to workshop): Once you arrive at the workshop with the device, move it to Repair Queue (Stage 3).'
                              )
                            : t(
                                'Sub-etapa 2.1 (Ida a recoger): Al recoger el dispositivo en el domicilio del cliente, confirma arriba para activar el viaje de regreso al taller.',
                                'Sub-stage 2.1 (Outbound pickup): Once you collect the device at the client address, confirm above to activate the return trip to the workshop.'
                              )}
                        </p>
                      )}
                    {missingRepairPhotosForNextStage && (
                      <p className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
                        {t(
                          'Requisito obligatorio: Sube ambas fotografías ("Cómo se recibe" y "Cómo se entrega") abajo para poder avanzar a Reparación completada / Prueba de calidad.',
                          'Required step: Upload both photos ("How It Was Received" and "How It Is Delivered") below before advancing to Repair Completed / Quality Testing.'
                        )}
                      </p>
                    )}
                    {activeOrder.currentStage === 'TECHNICAL_DIAGNOSIS' && (
                      <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                        {t(
                          'Orden en la cola de reparación (en espera de reparación). Permanecerá en este estado hasta que la pases a "Estamos trabajando en su dispositivo".',
                          'Order is in the repair queue (awaiting repair). It will remain in this status until you move it to "We are working on your device".'
                        )}
                      </p>
                    )}
                    {activeOrder.currentStage === 'READY_OR_SHIPPED' &&
                      !activeOrder.deliveryConfirmation?.confirmed && (
                        <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                          {t(
                            'Último paso (Entrega / Pago): Recibe el pago (costo del arreglo + costo de viaje + taxes 7%), guarda la versión digital en la base de datos e imprime el recibo con espacio de firma para el cliente.',
                            'Final step (Delivery / Payment): Collect payment (repair cost + travel fee + 7% tax), save the digital copy to the database, and print the client receipt with the delivery signature line.'
                          )}
                        </p>
                      )}
                  </div>

                  {/* Paso Final: Entrega / Pago (Arreglo + Viaje + Taxes 7% + Firma + Recibo Digital e Imprimible) */}
                  {activeOrder.currentStage === 'READY_OR_SHIPPED' && (
                    <DeliveryPaymentTechnicianControl
                      order={activeOrder}
                      workshopAddress={workshopAddress}
                      disabled={!canTechEditSelected}
                      onOrderFinalized={handleOrderDeliveryFinalized}
                    />
                  )}

                  {activeOrder.deliveryConfirmation?.confirmed ? (
                    <FinalRepairSummaryControl
                      order={activeOrder}
                      disabled={!canTechEditSelected}
                      onOrderUpdated={(updated, message) => {
                        applyUpdatedOrder(updated);
                        if (message) {
                          setFeedback({ type: 'success', text: message });
                        }
                      }}
                    />
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t(
                            'Nota para el historial de etapa (opcional)',
                            'Stage history note (optional)'
                          )}
                        </label>
                        <input
                          type="text"
                          disabled={!canTechEditSelected}
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder={t(
                            'Ej. Equipo revisado, iniciando reemplazo de componente...',
                            'e.g. Device inspected, starting component replacement...'
                          )}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t('Cotización Final Confirmada (USD)', 'Confirmed Final Quote (USD)')}
                        </label>
                        <div className="relative">
                          <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="number"
                            min={1}
                            disabled={!canTechEditSelected}
                            value={finalPriceInput}
                            onChange={(e) => setFinalPriceInput(e.target.value)}
                            placeholder={`${activeOrder.quote.minPriceUsd} - ${activeOrder.quote.maxPriceUsd}`}
                            className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          {t(
                            'Bitácora del Banco Técnico',
                            'Technical Workbench Log'
                          )}
                        </label>
                        <textarea
                          rows={2}
                          disabled={!canTechEditSelected}
                          value={techNotesInput}
                          onChange={(e) => setTechNotesInput(e.target.value)}
                          placeholder={t(
                            'Observaciones técnicas, pruebas realizadas, repuestos instalados...',
                            'Technical observations, tests performed, installed parts...'
                          )}
                          className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
                        />
                      </div>
                    </div>
                  )}
                  {/* Fotos del Antes y Después (disponible desde "Estamos trabajando en su dispositivo") */}
                  {(activeOrder.currentStage === 'AWAITING_APPROVAL' ||
                    activeOrder.currentStage === 'REPAIR_COMPLETED_QA' ||
                    activeOrder.currentStage === 'READY_OR_SHIPPED') && (
                    <RepairPhotosTechnicianControl
                      order={activeOrder}
                      disabled={!canTechEditSelected}
                      onOrderUpdated={(updated, message) => {
                        applyUpdatedOrder(updated);
                        if (message) {
                          setFeedback({ type: 'success', text: message });
                        }
                      }}
                    />
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  {activeOrder.evaluationStatus === 'PENDING_EVALUATION'
                    ? t(
                        'Completa y aprueba la evaluación técnica arriba. El avance de etapas del taller se habilitará cuando el cliente acepte el precio y confirme su método de entrega.',
                        'Complete and approve the technical evaluation above. Workshop stage progression unlocks once the client accepts the price and confirms their delivery method.'
                      )
                    : activeOrder.evaluationStatus === 'EVALUATION_APPROVED'
                      ? t(
                          'Evaluación enviada. Esperando que el cliente acepte el precio final y seleccione su método de entrega.',
                          'Evaluation sent. Waiting for the client to accept the final price and select their delivery method.'
                        )
                      : activeOrder.evaluationStatus === 'CLIENT_ACCEPTED'
                        ? t(
                            'El cliente aceptó el precio de reparación. Esperando confirmación del método de entrega / tarifa de recogida local para habilitar las etapas del taller.',
                            'Client accepted the repair price. Waiting for delivery method / local pickup fee agreement to unlock workshop stages.'
                          )
                        : t(
                            'El cliente rechazó la oferta de reparación.',
                            'The client declined the repair offer.'
                          )}
                </div>
              )}

              {/* Aviso de Mantenimiento General (solo disponible cuando el equipo ya llegó al taller) */}
              {hasDeviceReachedWorkshop(activeOrder) && (
                <MaintenanceAlertControl
                  order={activeOrder}
                  disabled={!canTechEditSelected}
                  onOrderUpdated={applyUpdatedOrder}
                />
              )}

              {/* Historial completo y comentarios extras del equipo técnico */}
              <OrderHistoryAndCommentsPanel
                order={activeOrder}
                onOrderUpdated={(updated, message) => {
                  applyUpdatedOrder(updated);
                  if (message) {
                    setFeedback({ type: 'success', text: message });
                  }
                }}
              />

              <div className="space-y-4 border-t border-slate-100 pt-4">
                <div
                  className={`grid gap-4 ${
                    isOrderWarrantyAndReceiptUnlocked(activeOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <BarcodeDisplay
                    value={activeOrder.barcodeId}
                    label={t('Etiqueta Interna Taller', 'Internal Workshop Tag')}
                    height={48}
                    width={1.7}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                    <BarcodeDisplay
                      value={resolveOrderWarranty(activeOrder).warrantyCode}
                      label={t('Etiqueta de Garantía', 'Warranty Tag')}
                      height={48}
                      width={1.7}
                      compact
                      showPrint
                    />
                  )}
                </div>
                <div
                  className={`grid gap-4 ${
                    isOrderWarrantyAndReceiptUnlocked(activeOrder) ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  <DataMatrixDisplay
                    value={activeOrder.barcodeId}
                    label={t('Data Matrix · Taller', 'Data Matrix · Workshop')}
                    size={84}
                    compact
                    showPrint
                  />
                  {isOrderWarrantyAndReceiptUnlocked(activeOrder) && (
                    <DataMatrixDisplay
                      value={resolveOrderWarranty(activeOrder).warrantyCode}
                      label={t('Data Matrix · Garantía', 'Data Matrix · Warranty')}
                      size={84}
                      compact
                      showPrint
                    />
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <p className="font-extrabold text-slate-900">
                    {t('Pre-diagnóstico inicial:', 'Initial pre-diagnosis:')}
                  </p>
                  <p className="mt-1 text-slate-600">
                    {activeOrder.diagnostic.suspectedFault}
                  </p>
                  <p className="mt-2 font-bold text-slate-800">
                    {t('Síntoma del cliente:', 'Client symptom:')}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {activeOrder.device.issueDescription}
                  </p>
                </div>
              </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <OrderPinActionModal
        order={pinModal?.order ?? null}
        mode={pinModal?.mode ?? null}
        onClose={() => setPinModal(null)}
        onOrderUpdated={(updated) => {
          applyUpdatedOrder(updated);
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${updated.orderNumber} modificada correctamente con PIN de Admin Máster.`,
              `Order ${updated.orderNumber} updated successfully with Master Admin PIN.`
            ),
          });
        }}
        onOrderArchived={(archivedOrder) => {
          removeOrderFromQueue(archivedOrder.orderNumber);
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${archivedOrder.orderNumber} archivada con PIN de Admin Máster. Se movió a Archivadas (sigue visible para el cliente).`,
              `Order ${archivedOrder.orderNumber} archived with Master Admin PIN. Moved to Archived (remains visible to the client).`
            ),
          });
        }}
        onOrderDeleted={(orderNumber) => {
          removeOrderFromQueue(orderNumber);
          setFeedback({
            type: 'success',
            text: t(
              `Orden ${orderNumber} eliminada permanentemente.`,
              `Order ${orderNumber} permanently deleted.`
            ),
          });
        }}
      />
    </div>
  );
}

function WorkshopLoadingFallback() {
  const { t } = useLanguage();
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
      {t('Cargando portal de taller...', 'Loading workshop portal...')}
    </div>
  );
}

export default function AdminWorkshopPage() {
  return (
    <Suspense fallback={<WorkshopLoadingFallback />}>
      <AdminWorkshopContent />
    </Suspense>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Camera,
  Upload,
  CheckCircle2,
  MapPin,
  Cpu,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Trash2,
  ScanBarcode,
  Clock,
  DollarSign,
  ClipboardCheck,
  RefreshCw,
  XCircle,
  ShieldCheck,
  UserCheck,
  ChevronDown,
  X,
} from 'lucide-react';
import {
  DEVICE_CATEGORIES,
  getCategoryLabel,
  getDisplayTechnicianName,
} from '@/lib/stages';
import { localizeEstimatedDays } from '@/lib/repair-plan';
import {
  DEFAULT_FULFILLMENT_METHODS_CONFIG,
  DEFAULT_WORKSHOP_ADDRESS,
} from '@/lib/ups';
import { canClientChangeFulfillment } from '@/lib/warranty';
import { apiFetch, isApiError } from '@/lib/api-client';
import { subscribeToOrdersSync } from '@/lib/live-sync';
import { useAuth } from './AuthProvider';
import { useLanguage } from './LanguageProvider';
import AuthModal from './AuthModal';
import PhoneVerificationGate from './PhoneVerificationGate';
import FulfillmentMethodSelector, {
  type FulfillmentFormState,
} from './FulfillmentMethodSelector';
import { MobileCollapsibleCard } from './MobileAppPrimitives';
import RepairPlanShowcase from './RepairPlanShowcase';
import WorkshopEvaluationAnimation from './WorkshopEvaluationAnimation';
import type {
  DeviceCategory,
  FulfillmentMethod,
  FulfillmentMethodsConfig,
  RepairOrder,
  UserProfile,
  WorkshopAddress,
} from '@/types/snapfix';

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function DeviceCaptureWizard() {
  const { user, refreshUser } = useAuth();
  const { locale, t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedOrderKey = searchParams.get('order')?.trim() || '';
  const editDeliveryMode = searchParams.get('editDelivery') === '1';
  const quoteMode = searchParams.get('quote') === '1';
  const autoAcceptQuote = searchParams.get('autoAcceptQuote') === '1';

  const hasRealAccount = Boolean(
    user &&
      user.authProvider !== 'anonymous' &&
      (user.authProvider === 'google' ||
        user.authProvider === 'phone' ||
        user.emailVerified === true)
  );
  const needsPhoneVerification = Boolean(
    user && user.role === 'CLIENT' && !user.phoneVerified
  );

  const [accountGateOpen, setAccountGateOpen] = useState(false);
  const [phoneGateOpen, setPhoneGateOpen] = useState(false);
  const [pendingAcceptAfterAuth, setPendingAcceptAfterAuth] = useState(false);
  const autoAcceptHandledRef = useRef(false);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [category, setCategory] = useState<DeviceCategory>('CONSOLE');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [showMobileSerial, setShowMobileSerial] = useState(false);
  const [issueDescription, setIssueDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);

  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [activeOrder, setActiveOrder] = useState<RepairOrder | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [refreshingEval, setRefreshingEval] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const [fulfillmentMethod, setFulfillmentMethod] =
    useState<FulfillmentMethod>('UPS_SHIPPING');
  const [enabledMethods, setEnabledMethods] = useState<FulfillmentMethodsConfig>(
    DEFAULT_FULFILLMENT_METHODS_CONFIG
  );
  const [workshopAddress, setWorkshopAddress] = useState<WorkshopAddress>(
    DEFAULT_WORKSHOP_ADDRESS
  );

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentForm, setFulfillmentForm] = useState<FulfillmentFormState>({
    streetAddress: '',
    city: '',
    stateCode: 'NE',
    zipCode: '',
    sameLocalAddress: false,
    pickupAddress: {
      streetAddress: '',
      city: '',
      state: 'NE',
      zipCode: '',
      referenceNotes: '',
    },
    deliveryAddress: {
      streetAddress: '',
      city: '',
      state: 'NE',
      zipCode: '',
      referenceNotes: '',
    },
  });
  const [editingLocalAddresses, setEditingLocalAddresses] = useState(false);
  const [respondingLocalPickup, setRespondingLocalPickup] = useState(false);

  const [confirmingFulfillment, setConfirmingFulfillment] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshFulfillmentMethods = useCallback(async () => {
    try {
      const res = await apiFetch<{ config: FulfillmentMethodsConfig }>(
        '/api/fulfillment-methods'
      );
      if (res.config) {
        setEnabledMethods(res.config);
      }
    } catch {
      // Conserva configuración actual
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ address: WorkshopAddress }>('/api/workshop-address').catch(() => null),
      apiFetch<{ config: FulfillmentMethodsConfig }>('/api/fulfillment-methods').catch(
        () => null
      ),
    ]).then(([addrRes, methodsRes]) => {
      if (!active) return;
      if (addrRes?.address) setWorkshopAddress(addrRes.address);
      if (methodsRes?.config) setEnabledMethods(methodsRes.config);
    });
    return () => {
      active = false;
    };
  }, []);

  // Revalida qué métodos están habilitados al entrar al Paso 3 o recibir un cambio en vivo del admin
  useEffect(() => {
    if (step !== 3) return;
    void refreshFulfillmentMethods();
    return subscribeToOrdersSync({
      onSync: () => void refreshFulfillmentMethods(),
      intervalMs: 6000,
    });
  }, [step, refreshFulfillmentMethods]);

  // Si el método seleccionado actualmente queda desactivado, cambia automáticamente al primero disponible
  useEffect(() => {
    if (enabledMethods[fulfillmentMethod] !== false) return;
    const orderPreference: FulfillmentMethod[] = [
      'UPS_SHIPPING',
      'LOCAL_PICKUP',
      'OMAHA_DROPOFF',
    ];
    const firstEnabled = orderPreference.find((m) => enabledMethods[m] !== false);
    if (firstEnabled) {
      setFulfillmentMethod(firstEnabled);
    }
  }, [enabledMethods, fulfillmentMethod]);

  useEffect(() => {
    if (user && user.authProvider !== 'anonymous') {
      setCustomerName((prev) =>
        !prev || prev === 'Cliente en Cotización' || prev === 'Quote Visitor'
          ? user.name
          : prev
      );
      setCustomerEmail((prev) => prev || user.email || '');
      setCustomerPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  const hydrateFromOrder = useCallback((loaded: RepairOrder, jumpStep = true) => {
    setActiveOrder(loaded);
    setCategory(loaded.device.category);
    setBrand(loaded.device.brand);
    setModel(loaded.device.model);
    setSerialNumber(loaded.device.serialNumber || '');
    setIssueDescription(loaded.device.issueDescription);
    setPhotos(loaded.device.photoDataUrls || []);
    setCustomerName(loaded.customerName);
    setCustomerEmail(loaded.customerEmail);
    setCustomerPhone(loaded.customerPhone || '');
    if (loaded.fulfillmentMethod) {
      setFulfillmentMethod(loaded.fulfillmentMethod);
    }
    if (loaded.shippingAddress || loaded.localPickup) {
      setFulfillmentForm((prev) => ({
        ...prev,
        ...(loaded.shippingAddress
          ? {
              streetAddress: loaded.shippingAddress.streetAddress,
              city: loaded.shippingAddress.city,
              stateCode: loaded.shippingAddress.state,
              zipCode: loaded.shippingAddress.zipCode,
            }
          : {}),
        ...(loaded.localPickup
          ? {
              sameLocalAddress: Boolean(loaded.localPickup.sameAddress),
              pickupAddress: {
                ...loaded.localPickup.pickupAddress,
                referenceNotes: loaded.localPickup.pickupAddress.referenceNotes || '',
              },
              deliveryAddress: {
                ...loaded.localPickup.deliveryAddress,
                referenceNotes: loaded.localPickup.deliveryAddress.referenceNotes || '',
              },
            }
          : {}),
      }));
    }
    const allowDeliveryEdit = editDeliveryMode && canClientChangeFulfillment(loaded);
    setEditingLocalAddresses(
      allowDeliveryEdit &&
        loaded.fulfillmentMethod === 'LOCAL_PICKUP' &&
        loaded.localPickup?.status === 'MUTUALLY_ACCEPTED'
    );

    if (jumpStep) {
      if (allowDeliveryEdit) {
        setStep(3);
      } else if (
        loaded.evaluationStatus === 'FULFILLMENT_CONFIRMED' ||
        !loaded.evaluationStatus
      ) {
        setStep(4);
        router.replace(`/track/${encodeURIComponent(loaded.orderNumber)}`);
      } else if (loaded.evaluationStatus === 'CLIENT_ACCEPTED') {
        setStep(3);
      } else {
        setStep(2);
      }
    }
  }, [editDeliveryMode, router]);

  // Permite retomar cualquier orden en evaluación o con oferta aprobada vía /diagnose?order=SFX-...
  useEffect(() => {
    if (!requestedOrderKey) return;
    let active = true;
    setLoadingOrder(true);
    setError(null);
    apiFetch<{ order: RepairOrder }>(
      `/api/orders/${encodeURIComponent(requestedOrderKey)}`
    )
      .then((res) => {
        if (active && res.order) {
          hydrateFromOrder(res.order, true);
        }
      })
      .catch((err) => {
        if (!active) return;
        // Si la cotización/orden fue eliminada por el taller, desaparecerá y llevará al inicio
        if (isApiError(err) && err.status === 404) {
          setActiveOrder(null);
          setError(null);
          router.replace('/');
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : t('No se pudo cargar tu orden.', 'Could not load your order.')
        );
      })
      .finally(() => {
        if (active) setLoadingOrder(false);
      });
    return () => {
      active = false;
    };
  }, [requestedOrderKey, hydrateFromOrder, router, t]);

  // Actualización en tiempo real mientras la orden está en cotización / entrega (detecta eliminación al instante)
  const refreshEvaluationStatus = useCallback(
    async (silent = false) => {
      if (!activeOrder) return;
      if (!silent) setRefreshingEval(true);
      try {
        const sinceParam =
          silent && activeOrder.updatedAt
            ? `?since=${encodeURIComponent(activeOrder.updatedAt)}`
            : '';
        const res = await apiFetch<{ unchanged?: boolean; order?: RepairOrder }>(
          `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}${sinceParam}`
        );
        if (!res.unchanged && res.order) {
          setActiveOrder(res.order);
          if (
            res.order.evaluationStatus === 'FULFILLMENT_CONFIRMED' &&
            !(editDeliveryMode && step === 3)
          ) {
            setStep(4);
            router.replace(`/track/${encodeURIComponent(res.order.orderNumber)}`);
          }
        }
      } catch (err) {
        if (isApiError(err) && err.status === 404) {
          // La cotización/orden fue eliminada: limpiar y llevar inmediatamente a la página de inicio
          setActiveOrder(null);
          setError(null);
          router.replace('/');
          return;
        }
        // Silencioso en polling automático para errores de red transitorios
      } finally {
        if (!silent) setRefreshingEval(false);
      }
    },
    [activeOrder, editDeliveryMode, router, step]
  );

  useEffect(() => {
    if (!activeOrder) return;
    if (step !== 2 && step !== 3) return;
    const isHighFrequency =
      (step === 2 && activeOrder.evaluationStatus === 'PENDING_EVALUATION') ||
      (step === 3 &&
        activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
        activeOrder.localPickup?.status === 'AWAITING_TECH_QUOTE' &&
        !editingLocalAddresses);

    return subscribeToOrdersSync({
      onSync: () => void refreshEvaluationStatus(true),
      intervalMs: isHighFrequency ? 4000 : 6000,
      orderNumberFilter: activeOrder.orderNumber,
    });
  }, [step, activeOrder, editingLocalAddresses, refreshEvaluationStatus]);

  function stopLiveCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setLiveCameraOpen(false);
  }

  async function startLiveCamera() {
    setCameraNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNotice(
        t(
          'Tu dispositivo no soporta cámara web directa. Usa "Subir / Tomar Foto".',
          'Your device does not support direct webcam capture. Use "Upload / Take Photo".'
        )
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setLiveCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraNotice(
        t(
          'No se pudo activar la cámara en vivo. Puedes tomar una foto o subir imagen desde tu galería.',
          'Could not activate live camera. You can upload an image from your gallery.'
        )
      );
    }
  }

  function captureFromLiveCamera() {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 960;
    canvas.height = videoRef.current.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      setPhotos((prev) => [...prev.slice(0, 3), dataUrl]);
    }
    stopLiveCamera();
  }

  async function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []).slice(0, 4 - photos.length);
    if (!files.length) return;
    try {
      const compressed = await Promise.all(files.map(compressImageFile));
      setPhotos((prev) => [...prev, ...compressed].slice(0, 4));
    } catch {
      setError(
        t(
          'No se pudo procesar alguna de las imágenes seleccionadas.',
          'Could not process one of the selected images.'
        )
      );
    }
    e.target.value = '';
  }

  // Paso 1: Envía la solicitud directamente al taller para evaluación técnica real
  async function handleSubmitForEvaluation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmittingRequest(true);
    try {
      const res = await apiFetch<{ order: RepairOrder }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          pendingEvaluation: true,
          guestQuote: !user,
          quoteOrigin: quoteMode || !user ? 'HOMEPAGE_SHORTCUT' : 'PORTAL',
          customerName: customerName || user?.name || undefined,
          customerEmail: (customerEmail || user?.email || '').trim() || undefined,
          customerPhone: customerPhone || user?.phone || undefined,
          device: {
            category,
            brand,
            model,
            serialNumber: serialNumber || undefined,
            issueDescription,
            photoDataUrls: photos,
          },
        }),
      });
      setActiveOrder(res.order);
      setStep(2);
      if (typeof window !== 'undefined') {
        const nextUrl = quoteMode || !user
          ? `/diagnose?quote=1&order=${encodeURIComponent(res.order.orderNumber)}`
          : `/diagnose?order=${encodeURIComponent(res.order.orderNumber)}`;
        window.history.replaceState(null, '', nextUrl);
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'PHONE_NOT_VERIFIED') {
        setPhoneGateOpen(true);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo enviar tu equipo a evaluación técnica.',
              'Could not submit your device for technical evaluation.'
            )
      );
    } finally {
      setSubmittingRequest(false);
    }
  }

  const completeApprovedOffer = useCallback(
    async (orderToApprove: RepairOrder, authenticatedUser?: UserProfile | null) => {
      setError(null);
      setSubmittingDecision(true);
      try {
        const res = await apiFetch<{ order: RepairOrder }>(
          `/api/orders/${encodeURIComponent(orderToApprove.orderNumber)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ decision: 'APPROVED' }),
          }
        );
        setActiveOrder(res.order);
        const owner = authenticatedUser ?? user;
        if (owner && owner.authProvider !== 'anonymous') {
          setCustomerName(res.order.customerName || owner.name);
          setCustomerEmail(res.order.customerEmail || owner.email || '');
          setCustomerPhone(res.order.customerPhone || owner.phone || '');
        }
        setPendingAcceptAfterAuth(false);
        setStep(3);
        if (typeof window !== 'undefined') {
          window.history.replaceState(
            null,
            '',
            `/diagnose?order=${encodeURIComponent(res.order.orderNumber)}`
          );
        }
      } catch (err) {
        if (isApiError(err) && err.status === 404) {
          setActiveOrder(null);
          router.replace('/');
          return;
        }
        if (isApiError(err) && err.code === 'PHONE_NOT_VERIFIED') {
          setPendingAcceptAfterAuth(true);
          setPhoneGateOpen(true);
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : t(
                'No se pudo registrar tu respuesta sobre la oferta.',
                'Could not record your decision on the offer.'
              )
        );
      } finally {
        setSubmittingDecision(false);
      }
    },
    [router, t, user]
  );

  // Si volvió de redirección Google con ?autoAcceptQuote=1, acepta la cotización y cae directo al Paso 3
  useEffect(() => {
    if (!autoAcceptQuote || autoAcceptHandledRef.current) return;
    if (!activeOrder || !hasRealAccount) return;
    if (needsPhoneVerification) {
      setPendingAcceptAfterAuth(true);
      setPhoneGateOpen(true);
      return;
    }
    if (activeOrder.evaluationStatus === 'EVALUATION_APPROVED') {
      autoAcceptHandledRef.current = true;
      void completeApprovedOffer(activeOrder, user);
    } else if (activeOrder.evaluationStatus === 'CLIENT_ACCEPTED') {
      autoAcceptHandledRef.current = true;
      setStep(3);
    }
  }, [
    activeOrder,
    autoAcceptQuote,
    completeApprovedOffer,
    hasRealAccount,
    needsPhoneVerification,
    user,
  ]);

  // Paso 2B: Cliente decide Aceptar Cotización (obliga a crear cuenta + teléfono verificado) o Rechazar oferta
  async function handleOfferDecision(decision: 'APPROVED' | 'REJECTED') {
    if (!activeOrder) return;
    if (decision === 'APPROVED') {
      if (!hasRealAccount) {
        setError(null);
        setPendingAcceptAfterAuth(true);
        setAccountGateOpen(true);
        return;
      }
      if (needsPhoneVerification) {
        setError(null);
        setPendingAcceptAfterAuth(true);
        setPhoneGateOpen(true);
        return;
      }
      await completeApprovedOffer(activeOrder, user);
      return;
    }

    setError(null);
    setSubmittingDecision(true);
    try {
      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decision: 'REJECTED' }),
        }
      );
      setActiveOrder(res.order);
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        setActiveOrder(null);
        router.replace('/');
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo registrar tu respuesta sobre la oferta.',
              'Could not record your decision on the offer.'
            )
      );
    } finally {
      setSubmittingDecision(false);
    }
  }

  // Paso 3: Cliente elige método de envío / entrega y confirma la orden (o solicita tarifa local)
  async function handleConfirmFulfillment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrder) return;
    setError(null);
    setConfirmingFulfillment(true);
    try {
      const resolvedDelivery = fulfillmentForm.sameLocalAddress
        ? fulfillmentForm.pickupAddress
        : fulfillmentForm.deliveryAddress;

      const res = await apiFetch<{
        order: RepairOrder;
        awaitingLocalPickupAgreement?: boolean;
      }>(
        `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}/fulfillment`,
        {
          method: 'POST',
          body: JSON.stringify({
            fulfillmentMethod,
            customerName,
            customerEmail: customerEmail.trim() || undefined,
            customerPhone: customerPhone || undefined,
            shippingAddress:
              fulfillmentMethod === 'UPS_SHIPPING'
                ? {
                    streetAddress: fulfillmentForm.streetAddress,
                    city: fulfillmentForm.city,
                    state: fulfillmentForm.stateCode,
                    zipCode: fulfillmentForm.zipCode,
                  }
                : undefined,
            localPickup:
              fulfillmentMethod === 'LOCAL_PICKUP'
                ? {
                    pickupAddress: fulfillmentForm.pickupAddress,
                    deliveryAddress: resolvedDelivery,
                    sameAddress: fulfillmentForm.sameLocalAddress,
                  }
                : undefined,
          }),
        }
      );
      setActiveOrder(res.order);
      setEditingLocalAddresses(false);
      if (
        res.awaitingLocalPickupAgreement ||
        (res.order.fulfillmentMethod === 'LOCAL_PICKUP' &&
          res.order.localPickup?.status !== 'MUTUALLY_ACCEPTED')
      ) {
        // Permanece en Paso 3 hasta que el técnico establezca la tarifa y ambos acepten
        return;
      }
      setStep(4);
      router.replace(`/track/${encodeURIComponent(res.order.orderNumber)}`);
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        setActiveOrder(null);
        setError(null);
        router.replace('/');
        return;
      }
      if (isApiError(err) && err.code === 'PHONE_NOT_VERIFIED') {
        setPhoneGateOpen(true);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo confirmar la entrega de tu orden.',
              'Could not confirm delivery for your order.'
            )
      );
    } finally {
      setConfirmingFulfillment(false);
    }
  }

  // Paso 3 (Retiro/Entrega Local): Cliente acepta o rechaza la tarifa establecida por el técnico
  async function handleClientLocalPickupDecision(decision: 'ACCEPT' | 'DECLINE') {
    if (!activeOrder) return;
    setError(null);
    setRespondingLocalPickup(true);
    try {
      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(activeOrder.orderNumber)}/local-pickup`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: decision === 'ACCEPT' ? 'CLIENT_ACCEPT' : 'CLIENT_DECLINE',
          }),
        }
      );
      setActiveOrder(res.order);
      if (
        decision === 'ACCEPT' &&
        res.order.localPickup?.status === 'MUTUALLY_ACCEPTED'
      ) {
        setStep(4);
        router.replace(`/track/${encodeURIComponent(res.order.orderNumber)}`);
      } else if (decision === 'DECLINE') {
        setEditingLocalAddresses(true);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo procesar tu respuesta sobre la tarifa local.',
              'Could not process your response on the local fee.'
            )
      );
    } finally {
      setRespondingLocalPickup(false);
    }
  }

  function resetForNewRequest() {
    setActiveOrder(null);
    setBrand('');
    setModel('');
    setSerialNumber('');
    setIssueDescription('');
    setPhotos([]);
    setError(null);
    setStep(1);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/diagnose');
    }
  }

  const stepsMeta = [
    { num: 1, title: t('Equipo y Foto', 'Device & Photo') },
    { num: 2, title: t('Evaluación', 'Evaluation') },
    { num: 3, title: t('Envío / Taller', 'Shipping / Lab') },
    { num: 4, title: t('Línea de Tiempo', 'Live Timeline') },
  ];

  const confirmedFinalPrice =
    activeOrder?.quote.finalPriceUsd ?? activeOrder?.quote.minPriceUsd ?? 0;

  if (loadingOrder) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-kickoff">
        <RefreshCw className="mx-auto h-6 w-6 animate-spin text-snap-green-dark" />
        <p className="mt-3 font-semibold">
          {t('Cargando el estado de tu evaluación...', 'Loading your evaluation status...')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-3.5 shadow-kickoff md:rounded-3xl md:p-4">
        {/* Indicador compacto de barra de progreso SOLO en teléfono (< 768px) */}
        <div className="md:hidden">
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span className="text-slate-950">
              {t('Paso', 'Step')} {step}/4 · {stepsMeta[Math.max(0, Math.min(3, step - 1))].title}
            </span>
            <span className="text-snap-green-dark">{Math.round((step / 4) * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-snap-green transition-all duration-300"
              style={{ width: `${Math.round((step / 4) * 100)}%` }}
            />
          </div>
        </div>

        {/* Pasos horizontales de escritorio (>= 768px — 100% intactos en PC) */}
        <div className="hidden grid-cols-4 gap-2 md:grid">
          {stepsMeta.map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <div
                key={s.num}
                className="flex flex-row items-center gap-2.5 text-left"
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition ${
                    done
                      ? 'bg-snap-green text-slate-950'
                      : active
                        ? 'bg-slate-950 text-white'
                        : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {done ? <CheckCircle2 className="h-4 w-4" /> : s.num}
                </span>
                <span
                  className={`text-xs font-bold ${
                    active || done ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {s.title}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* ================= PASO 1 ================= */}
      {step === 1 && (
        <form
          onSubmit={handleSubmitForEvaluation}
          className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-kickoff md:space-y-6 md:p-8"
        >
          <h2 className="text-lg font-extrabold tracking-tight text-slate-950 md:text-2xl">
            {t('¿Qué equipo deseas reparar?', 'Which device needs repair?')}
          </h2>

          {/* Categorías: carrusel compacto horizontal en móvil (< 768px), grilla 5 cols en PC */}
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-5 md:gap-3 md:overflow-visible md:px-0 md:pb-0">
            {DEVICE_CATEGORIES.map((item) => {
              const selected = category === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCategory(item.key)}
                  className={`shrink-0 rounded-2xl border px-3.5 py-2.5 text-left transition md:shrink md:p-3.5 ${
                    selected
                      ? 'border-snap-green bg-snap-green-soft ring-2 ring-snap-green/25'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <p className="whitespace-nowrap text-xs font-extrabold text-slate-950 md:whitespace-normal md:text-sm">
                    {locale === 'en' ? item.labelEn : item.label}
                  </p>
                  <p className="mt-1 hidden line-clamp-2 text-[11px] leading-snug text-slate-500 md:block">
                    {item.examples}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 md:mb-1.5">
                {t('Marca *', 'Brand *')}
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Sony, Apple, ASUS"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20 md:px-3.5"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 md:mb-1.5">
                {t('Modelo exacto *', 'Exact Model *')}
              </label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="PS5 Slim, MacBook"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20 md:px-3.5"
              />
            </div>
            <div className="col-span-2 md:col-span-1">
              <button
                type="button"
                onClick={() => setShowMobileSerial((v) => !v)}
                className="mb-1 inline-flex items-center gap-1 text-xs font-bold text-slate-500 md:hidden"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showMobileSerial ? 'rotate-180' : ''}`}
                />
                {t('Número de serie (opcional)', 'Serial Number (optional)')}
              </button>
              <label className="mb-1.5 hidden text-xs font-bold text-slate-700 md:block">
                {t('Número de serie (opcional)', 'Serial Number (optional)')}
              </label>
              <div className={`${showMobileSerial || serialNumber ? 'block' : 'hidden'} md:block`}>
                <input
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="CFI-2015 / C02..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20 md:px-3.5"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 md:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {t(
                  'Fotos del daño (hasta 4 · opcional)',
                  'Damage photos (up to 4 · optional)'
                )}
              </label>
              <span className="text-xs font-semibold text-slate-400">
                {photos.length}/4 {t('fotos', 'photos')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:gap-3">
              <button
                type="button"
                onClick={liveCameraOpen ? stopLiveCamera : startLiveCamera}
                className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-snap-green-border bg-snap-green-soft/60 px-3 py-3 text-xs font-bold text-snap-green-dark transition hover:border-snap-green hover:bg-snap-green-soft md:gap-2 md:px-4 md:py-4 md:text-sm"
              >
                <Camera className="h-4 w-4 shrink-0 md:h-5 md:w-5" />
                {liveCameraOpen
                  ? t('Cerrar Cámara', 'Close Camera')
                  : t('Cámara en Vivo', 'Live Camera')}
              </button>

              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark md:gap-2 md:px-4 md:py-4 md:text-sm">
                <Upload className="h-4 w-4 shrink-0 md:h-5 md:w-5" />
                {t('Subir / Foto', 'Upload / Photo')}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={handleFileInput}
                  className="hidden"
                />
              </label>
            </div>

            {cameraNotice && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                {cameraNotice}
              </p>
            )}

            {liveCameraOpen && (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-3">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="mx-auto max-h-72 w-full rounded-xl object-cover"
                />
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={captureFromLiveCamera}
                    className="inline-flex items-center gap-2 rounded-full bg-snap-green px-6 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
                  >
                    <Camera className="h-4 w-4" />
                    {t('Capturar Foto', 'Capture Photo')}
                  </button>
                  <button
                    type="button"
                    onClick={stopLiveCamera}
                    className="rounded-full bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    {t('Cancelar', 'Cancel')}
                  </button>
                </div>
              </div>
            )}

            {photos.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {photos.map((src, idx) => (
                  <div
                    key={idx}
                    className="group relative overflow-hidden rounded-2xl border border-slate-200"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`${t('Foto', 'Photo')} ${idx + 1}`}
                      className="h-28 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPhotos((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={t('Eliminar foto', 'Remove photo')}
                      className="absolute right-2 top-2 rounded-full bg-slate-950/80 p-1.5 text-white transition hover:bg-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              {t('Describe el problema o síntoma *', 'Describe the issue or symptom *')}
            </label>
            <textarea
              required
              minLength={8}
              rows={4}
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              placeholder={t(
                'Ej. Mi PlayStation 5 sufrió un golpe en el cable HDMI, enciende con luz blanca pero no da señal de video...',
                'e.g. My PlayStation 5 HDMI port was damaged, white light turns on but no video signal on TV...'
              )}
              className="w-full rounded-2xl border border-slate-200 p-4 text-sm text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
            />
          </div>

          <button
            type="submit"
            disabled={submittingRequest}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-4 text-base font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
          >
            <ClipboardCheck className="h-5 w-5" />
            {submittingRequest
              ? t('Enviando al taller para cotización...', 'Submitting to workshop for quote...')
              : !hasRealAccount || quoteMode
                ? t('Solicitar Cotización Técnica', 'Request Technical Quote')
                : t('Solicitar Evaluación Técnica', 'Request Technical Evaluation')}
          </button>
        </form>
      )}

      {/* ================= PASO 2A: EN EVALUACIÓN POR NUESTROS TÉCNICOS ================= */}
      {step === 2 &&
        activeOrder &&
        activeOrder.evaluationStatus === 'PENDING_EVALUATION' && (
          <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-extrabold text-snap-green-dark">
                    <Clock className="h-3.5 w-3.5" />
                    {t('Paso 2 · Evaluación en Curso', 'Step 2 · Evaluation in Progress')}
                  </span>
                  <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                    {activeOrder.orderNumber}
                  </span>
                </div>
                <h2 className="mt-3 text-2xl font-black tracking-tight text-slate-950">
                  {t(
                    'Tu dispositivo está siendo evaluado por nuestros técnicos',
                    'Your device is being evaluated by our technicians'
                  )}
                </h2>
              </div>
            </div>

            {/* Animación SnapFix del muñequito verde evaluando en el taller */}
            <WorkshopEvaluationAnimation
              technicianName={getDisplayTechnicianName(activeOrder)}
              orderNumber={activeOrder.orderNumber}
            />

            {/* Resumen del equipo enviado */}
            <div className="grid gap-3.5 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('Equipo Registrado', 'Registered Device')}
                </p>
                <p className="mt-1 text-sm font-extrabold text-slate-950">
                  {activeOrder.device.brand} {activeOrder.device.model}
                </p>
                <p className="text-xs font-semibold text-snap-green-dark">
                  {getCategoryLabel(activeOrder.device.category, locale)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('Estado de Revisión', 'Review Status')}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-950">
                  {getDisplayTechnicianName(activeOrder) ? (
                    <>
                      <UserCheck className="h-4 w-4 text-snap-green-dark" />
                      {getDisplayTechnicianName(activeOrder)}
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4 text-snap-green-dark" />
                      {t('Asignando técnico...', 'Assigning technician...')}
                    </>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {t('Actualización automática activa', 'Automatic live updates active')}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('Próximo Paso', 'Next Step')}
                </p>
                <p className="mt-1 text-sm font-extrabold text-slate-950">
                  {t('Plan y Precio Final', 'Repair Plan & Final Price')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              {hasRealAccount ? (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t('Ir a Mi Portal (puedes volver luego)', 'Go to My Portal (return anytime)')}
                </Link>
              ) : (
                <Link
                  href="/"
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t('Volver al Inicio', 'Back to Home')}
                </Link>
              )}

              <button
                type="button"
                disabled={refreshingEval}
                onClick={() => void refreshEvaluationStatus(false)}
                className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${refreshingEval ? 'animate-spin' : ''}`} />
                {refreshingEval
                  ? t('Verificando resultado...', 'Checking result...')
                  : t('Actualizar Estado de Evaluación', 'Refresh Evaluation Status')}
              </button>
            </div>
          </div>
        )}

      {/* ================= PASO 2B: EVALUACIÓN APROBADA POR EL TÉCNICO -> CONTINUAR O RECHAZAR ================= */}
      {step === 2 &&
        activeOrder &&
        (activeOrder.evaluationStatus === 'EVALUATION_APPROVED' ||
          activeOrder.evaluationStatus === 'CLIENT_ACCEPTED' ||
          activeOrder.evaluationStatus === 'FULFILLMENT_CONFIRMED') && (
          <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-extrabold text-snap-green-dark">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('Evaluación Técnica Aprobada', 'Approved Technical Evaluation')}
                  </span>
                  <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                    {activeOrder.orderNumber}
                  </span>
                </div>
                <h2 className="mt-3 text-2xl font-extrabold text-slate-950">
                  {getCategoryLabel(activeOrder.device.category, locale)} ·{' '}
                  {activeOrder.device.brand} {activeOrder.device.model}
                </h2>
                {(getDisplayTechnicianName(activeOrder) ||
                  activeOrder.evaluationApprovedByName) && (
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    {t('Técnico asignado:', 'Assigned technician:')}{' '}
                    <strong className="text-slate-800">
                      {getDisplayTechnicianName(activeOrder) ||
                        activeOrder.evaluationApprovedByName}
                    </strong>
                  </p>
                )}
              </div>

              <div className="rounded-2xl border-2 border-snap-green bg-snap-green-soft px-5 py-3.5 text-right">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-snap-green-deep">
                  {t('Precio Final del Arreglo', 'Final Repair Price')}
                </p>
                <p className="text-3xl font-black text-slate-950">
                  ${confirmedFinalPrice}{' '}
                  <span className="text-sm font-bold text-slate-500">USD</span>
                </p>
                <p className="text-[11px] font-semibold text-slate-600">
                  {t('Establecido por tu técnico', 'Set by your technician')}
                </p>
              </div>
            </div>

            <div
              className={`grid gap-3.5 ${
                activeOrder.diagnostic.microsolderingLikely ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t('Severidad', 'Severity')}
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-950">
                    {activeOrder.diagnostic.severity === 'CRITICAL'
                      ? t('Crítica', 'Critical')
                      : activeOrder.diagnostic.severity === 'HIGH'
                        ? t('Alta', 'High')
                        : activeOrder.diagnostic.severity === 'MEDIUM'
                          ? t('Media', 'Medium')
                          : t('Baja', 'Low')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <Clock className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t('Tiempo de Reparación', 'Turnaround Time')}
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-950">
                    {localizeEstimatedDays(activeOrder.diagnostic.estimatedDays, locale)}
                  </p>
                </div>
              </div>

              {activeOrder.diagnostic.microsolderingLikely && (
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                    <Cpu className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {t('Requisito Especial', 'Special Requirement')}
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-slate-950">
                      {t('Microsoldadura', 'Microsoldering')}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <MobileCollapsibleCard
              title={t('Plan y Pasos de Reparación', 'Repair Plan & Steps')}
              icon={
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <ClipboardCheck className="h-4 w-4" />
                </span>
              }
              className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 md:rounded-none md:border-0 md:bg-transparent md:p-0"
            >
              <RepairPlanShowcase
                diagnostic={activeOrder.diagnostic}
                device={activeOrder.device}
                deviceLabel={`${getCategoryLabel(activeOrder.device.category, locale)} · ${activeOrder.device.brand} ${activeOrder.device.model}`}
              />
            </MobileCollapsibleCard>

            {/* Botones de decisión del cliente: Continuar a la entrega o Rechazar oferta */}
            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-2 sm:flex-row sm:items-center sm:justify-between">
              {activeOrder.evaluationStatus === 'FULFILLMENT_CONFIRMED' ? (
                <>
                  <Link
                    href={`/track/${encodeURIComponent(activeOrder.orderNumber)}`}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 px-6 py-3.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {t('Volver a la Línea de Tiempo', 'Back to Live Timeline')}
                  </Link>

                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-7 py-3.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white"
                  >
                    {t('Cambiar Método de Entrega', 'Change Delivery Method')}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={submittingDecision}
                    onClick={() => void handleOfferDecision('REJECTED')}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-6 py-3.5 text-sm font-extrabold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" />
                    {submittingDecision
                      ? t('Procesando...', 'Processing...')
                      : t('Rechazar Oferta', 'Decline Offer')}
                  </button>

                  <button
                    type="button"
                    disabled={submittingDecision}
                    onClick={() => void handleOfferDecision('APPROVED')}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-7 py-3.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                  >
                    {submittingDecision
                      ? t('Confirmando...', 'Confirming...')
                      : !hasRealAccount
                        ? t('Aceptar Cotización y Continuar', 'Accept Quote & Continue')
                        : t('Continuar a la Entrega', 'Continue to Delivery')}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      {/* ================= PASO 2C: OFERTA RECHAZADA POR EL CLIENTE ================= */}
      {step === 2 &&
        activeOrder &&
        activeOrder.evaluationStatus === 'CLIENT_REJECTED' && (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-700">
              <XCircle className="h-7 w-7" />
            </span>
            <h2 className="mt-4 text-2xl font-black text-slate-950">
              {t('Oferta Rechazada', 'Offer Declined')}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
              {t(
                `Has rechazado la oferta de reparación para la orden ${activeOrder.orderNumber}. No se aplicará ningún cobro y la orden quedará archivada en tu historial.`,
                `You declined the repair offer for order ${activeOrder.orderNumber}. No charge will be applied and the order remains archived in your history.`
              )}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={hasRealAccount ? '/dashboard' : '/'}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                {hasRealAccount
                  ? t('Volver a Mi Portal', 'Back to My Portal')
                  : t('Volver al Inicio', 'Back to Home')}
              </Link>
              <button
                type="button"
                onClick={resetForNewRequest}
                className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
              >
                {t('Crear Nueva Solicitud', 'Create New Request')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

      {/* ================= PASO 3: ENVÍO / ENTREGA ================= */}
      {step === 3 && activeOrder && !hasRealAccount && (
        <div className="rounded-3xl border border-snap-green-border bg-white p-8 text-center shadow-kickoff sm:p-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-2xl font-black text-slate-950">
            {t(
              'Crea tu cuenta para elegir la forma de entrega',
              'Create your account to choose a delivery method'
            )}
          </h2>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('Volver a la Cotización', 'Back to Quote')}
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingAcceptAfterAuth(true);
                setAccountGateOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
            >
              {t('Crear Cuenta y Continuar', 'Create Account & Continue')}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 3 && activeOrder && hasRealAccount && (() => {
        const inLocalNegotiation =
          fulfillmentMethod === 'LOCAL_PICKUP' &&
          activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
          !editingLocalAddresses &&
          (activeOrder.localPickup?.status === 'AWAITING_TECH_QUOTE' ||
            activeOrder.localPickup?.status === 'AWAITING_CLIENT_ACCEPTANCE');

        const isUpdatingExistingDelivery =
          editDeliveryMode ||
          activeOrder.evaluationStatus === 'FULFILLMENT_CONFIRMED';
        const selectedMethodAvailable = enabledMethods[fulfillmentMethod] !== false;

        return (
          <form
            onSubmit={handleConfirmFulfillment}
            className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
                  <ScanBarcode className="h-3.5 w-3.5" />
                  {isUpdatingExistingDelivery
                    ? t('Cambiar Método de Entrega', 'Change Delivery Method')
                    : t('Paso 3 · Logística y Entrega', 'Step 3 · Logistics & Delivery')}
                </span>
                <span className="rounded-full bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-snap-green">
                  {activeOrder.orderNumber}
                </span>
              </div>
              <h2 className="mt-2 text-2xl font-extrabold text-slate-950">
                {isUpdatingExistingDelivery
                  ? t(
                      'Elige tu nuevo método de entrega',
                      'Choose your new delivery method'
                    )
                  : t('¿Cómo nos harás llegar tu equipo?', 'How will you send us your device?')}
              </h2>
            </div>

            <FulfillmentMethodSelector
              method={fulfillmentMethod}
              onSelectMethod={(next) => {
                if (enabledMethods[next] === false) return;
                setFulfillmentMethod(next);
                setError(null);
              }}
              enabledMethods={enabledMethods}
              workshopAddress={workshopAddress}
              form={fulfillmentForm}
              onChangeForm={(patch) =>
                setFulfillmentForm((prev) => ({ ...prev, ...patch }))
              }
              activeOrder={activeOrder}
              confirmedRepairPrice={confirmedFinalPrice}
              editingLocalAddresses={editingLocalAddresses}
              onEditLocalAddresses={setEditingLocalAddresses}
              refreshingLocalPickup={refreshingEval}
              onRefreshLocalPickup={() => void refreshEvaluationStatus(false)}
              respondingLocalPickup={respondingLocalPickup}
              onClientLocalPickupDecision={(decision) =>
                void handleClientLocalPickupDecision(decision)
              }
            />

            {!inLocalNegotiation && selectedMethodAvailable && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {t('Tu nombre completo *', 'Full name *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={t('Tu nombre completo', 'Your full name')}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {customerPhone.trim()
                        ? t('Correo electrónico (opcional)', 'Email address (optional)')
                        : t('Correo electrónico *', 'Email address *')}
                    </label>
                    <input
                      type="email"
                      required={!customerPhone.trim()}
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {t('Teléfono (opcional)', 'Phone (optional)')}
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="(402) 555-0194"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green-border bg-snap-green-soft/60 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2 font-extrabold text-slate-900">
                    <DollarSign className="h-4 w-4 text-snap-green-dark" />
                    {t('Precio final de reparación aprobado:', 'Approved final repair price:')} $
                    {confirmedFinalPrice} USD
                  </div>
                </div>
              </>
            )}

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {isUpdatingExistingDelivery && (
                  <Link
                    href={`/track/${encodeURIComponent(activeOrder.orderNumber)}`}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-5 py-3 text-sm font-bold text-slate-800 transition hover:border-snap-green hover:bg-snap-green-soft"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {t('Volver a la Línea de Tiempo', 'Back to Timeline')}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t('Volver a la Evaluación', 'Back to Evaluation')}
                </button>
              </div>

              {!inLocalNegotiation && selectedMethodAvailable && (
                <button
                  type="submit"
                  disabled={confirmingFulfillment}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-7 py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                >
                  {fulfillmentMethod === 'LOCAL_PICKUP' ? (
                    <MapPin className="h-4 w-4" />
                  ) : (
                    <ScanBarcode className="h-4 w-4" />
                  )}
                  {confirmingFulfillment
                    ? fulfillmentMethod === 'LOCAL_PICKUP'
                      ? t('Enviando direcciones...', 'Submitting addresses...')
                      : isUpdatingExistingDelivery
                        ? t('Actualizando entrega...', 'Updating delivery...')
                        : t('Confirmando orden...', 'Confirming order...')
                    : fulfillmentMethod === 'LOCAL_PICKUP'
                      ? isUpdatingExistingDelivery
                        ? t(
                            'Cambiar a Retiro Local y Solicitar Tarifa',
                            'Switch to Local Pickup & Request Fee'
                          )
                        : t(
                            'Enviar Direcciones y Solicitar Precio de Recogida/Entrega',
                            'Submit Addresses & Request Pickup/Delivery Price'
                          )
                      : isUpdatingExistingDelivery
                        ? t('Guardar Nuevo Método de Entrega', 'Save New Delivery Method')
                        : t(
                            'Confirmar Entrega y Finalizar Orden',
                            'Confirm Delivery & Finalize Order'
                          )}
                </button>
              )}
            </div>
          </form>
        );
      })()}

      {/* ================= PASO 4: REDIRECCIÓN INMEDIATA A ETAPA 2 · LÍNEA DE TIEMPO EN VIVO ================= */}
      {step === 4 && activeOrder && (
        <div className="rounded-3xl border border-snap-green bg-white p-10 text-center shadow-kickoff">
          <RefreshCw className="mx-auto h-7 w-7 animate-spin text-snap-green-dark" />
          <h2 className="mt-4 text-xl font-black text-slate-950">
            {t('¡Orden confirmada! Abriendo Etapa 2...', 'Order confirmed! Opening Stage 2...')}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {t(
              `Cargando la línea de tiempo en vivo y animación de tu orden ${activeOrder.orderNumber}.`,
              `Loading the live timeline and animation for order ${activeOrder.orderNumber}.`
            )}
          </p>
          <Link
            href={`/track/${encodeURIComponent(activeOrder.orderNumber)}`}
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
          >
            {t('Ir a la Línea de Tiempo en Vivo', 'Go to Live Timeline')}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
      {/* Modal obligatorio de Crear Cuenta al aceptar la cotización -> cae directo al Paso 3 (Entrega) */}
      <AuthModal
        open={accountGateOpen}
        defaultTab="register"
        allowAnonymous={false}
        titleOverride={t(
          'Crea tu cuenta para continuar',
          'Create your account to continue'
        )}
        redirectNextPath={
          activeOrder
            ? `/diagnose?order=${encodeURIComponent(activeOrder.orderNumber)}&autoAcceptQuote=1`
            : '/diagnose'
        }
        onClose={() => {
          setAccountGateOpen(false);
          setPendingAcceptAfterAuth(false);
        }}
        onAuthenticated={async (authenticatedUser) => {
          setAccountGateOpen(false);
          await refreshUser();
          if (authenticatedUser.role === 'CLIENT' && !authenticatedUser.phoneVerified) {
            setPhoneGateOpen(true);
            return;
          }
          if (activeOrder && (pendingAcceptAfterAuth || activeOrder.evaluationStatus === 'EVALUATION_APPROVED')) {
            await completeApprovedOffer(activeOrder, authenticatedUser);
          } else if (activeOrder) {
            setStep(3);
          }
        }}
      />

      {/* Modal obligatorio de verificación de teléfono móvil por SMS */}
      {phoneGateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md">
            <button
              type="button"
              onClick={() => {
                setPhoneGateOpen(false);
                setPendingAcceptAfterAuth(false);
              }}
              aria-label={t('Cerrar', 'Close')}
              className="absolute right-4 top-4 z-10 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
            <PhoneVerificationGate
              initialPhone={user?.phone || customerPhone}
              onVerified={async (verifiedUser) => {
                setPhoneGateOpen(false);
                await refreshUser();
                setCustomerPhone(verifiedUser.phone || customerPhone);
                if (
                  activeOrder &&
                  (pendingAcceptAfterAuth || activeOrder.evaluationStatus === 'EVALUATION_APPROVED')
                ) {
                  await completeApprovedOffer(activeOrder, verifiedUser);
                }
              }}
              onBack={() => {
                setPhoneGateOpen(false);
                setPendingAcceptAfterAuth(false);
              }}
              backLabelEs="Cancelar"
              backLabelEn="Cancel"
            />
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  KeyRound,
  UserPlus,
  Wrench,
  ShieldCheck,
  Copy,
  Check,
  Lock,
  ShieldAlert,
  Power,
  ArrowRight,
  ArrowLeft,
  Trash2,
  Eye,
  EyeOff,
  ClipboardList,
  MapPin,
  BellRing,
  Mail,
  ChevronDown,
  ChevronUp,
  Archive,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import FulfillmentMethodsAdminControl from '@/components/FulfillmentMethodsAdminControl';
import { MobileCollapsibleCard } from '@/components/MobileAppPrimitives';
import { apiFetch } from '@/lib/api-client';
import { subscribeToOrdersSync } from '@/lib/live-sync';
import { DEFAULT_MARKETING_EMAIL_CONFIG } from '@/lib/maintenance';
import {
  getBrowserNotificationPermission,
  getCurrentDevicePushSubscribed,
  getStoredQuoteAlertsEnabled,
  requestBrowserNotificationPermission,
  sendServerTestWebPush,
  setStoredQuoteAlertsEnabled,
  subscribeCurrentDeviceToWebPush,
  unsubscribeCurrentDeviceFromWebPush,
  type BrowserNotificationState,
} from '@/lib/quote-notifications';
import { DEFAULT_WORKSHOP_ADDRESS, formatWorkshopCityStateZip } from '@/lib/ups';
import type {
  MarketingEmailConfig,
  RepairOrder,
  UserProfile,
  WorkshopAddress,
} from '@/types/snapfix';

const MasterArchivedOrdersPanel = dynamic(
  () => import('@/components/MasterArchivedOrdersPanel'),
  { ssr: false }
);
const MasterGlobalOrdersPanel = dynamic(
  () => import('@/components/MasterGlobalOrdersPanel'),
  { ssr: false }
);
const MasterNotificationsPanel = dynamic(
  () => import('@/components/MasterNotificationsPanel'),
  { ssr: false }
);

interface MasterTechnicianItem extends UserProfile {
  assignedPin?: string | null;
  hasPersonalPin?: boolean;
}

interface MasterAdminData {
  masterAdmin: UserProfile | null;
  workshopTechPin: string | null;
  technicians: MasterTechnicianItem[];
  clients: UserProfile[];
  firebaseAdminConfigured: boolean;
  dbStatus: {
    configuredProvider: string;
    activeProvider: string;
    firebaseProjectId?: string;
    fallbackReason?: string;
  };
}

function generateClientSixDigits(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default function MasterAdminPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const isMaster = user?.role === 'MASTER_ADMIN' && user?.emailVerified !== false;

  const [data, setData] = useState<MasterAdminData | null>(null);
  const [globalOrders, setGlobalOrders] = useState<RepairOrder[]>([]);
  const [archivedOrders, setArchivedOrders] = useState<RepairOrder[]>([]);
  const globalVersionSigRef = useRef<string | null>(null);
  const archivedVersionSigRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeView, setActiveView] = useState<
    'management' | 'orders' | 'notifications' | 'archived'
  >('management');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [masterPushPerm, setMasterPushPerm] =
    useState<BrowserNotificationState>('default');
  const [masterPushSubscribed, setMasterPushSubscribed] = useState(false);
  const [masterPushBusy, setMasterPushBusy] = useState(false);

  useEffect(() => {
    const perm = getBrowserNotificationPermission();
    const enabled = getStoredQuoteAlertsEnabled();
    setMasterPushPerm(perm);
    if (!isMaster) return;
    let active = true;
    void (async () => {
      const sub = await getCurrentDevicePushSubscribed();
      if (!active) return;
      if (sub) {
        setMasterPushSubscribed(true);
        if (perm === 'granted' && enabled) {
          await subscribeCurrentDeviceToWebPush();
        }
      } else if (perm === 'granted' && enabled) {
        const res = await subscribeCurrentDeviceToWebPush();
        if (active && res.ok) setMasterPushSubscribed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [isMaster]);

  async function handleToggleMasterPhonePush() {
    setMasterPushBusy(true);
    try {
      if (masterPushSubscribed) {
        await unsubscribeCurrentDeviceFromWebPush();
        setMasterPushSubscribed(false);
        setStoredQuoteAlertsEnabled(false);
      } else {
        const perm = await requestBrowserNotificationPermission();
        setMasterPushPerm(perm);
        if (perm === 'granted') {
          setStoredQuoteAlertsEnabled(true);
          const subRes = await subscribeCurrentDeviceToWebPush();
          if (subRes.ok) {
            setMasterPushSubscribed(true);
            await sendServerTestWebPush();
          }
        }
      }
    } finally {
      setMasterPushBusy(false);
    }
  }

  const [currentMasterPin, setCurrentMasterPin] = useState('');
  const [newMasterPin, setNewMasterPin] = useState('');
  const [confirmMasterPin, setConfirmMasterPin] = useState('');
  const [showMasterPinFields, setShowMasterPinFields] = useState(false);
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [savingMasterPin, setSavingMasterPin] = useState(false);
  const [masterPinFeedback, setMasterPinFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [techName, setTechName] = useState('');
  const [techPhone, setTechPhone] = useState('');
  const [techSpecialty, setTechSpecialty] = useState('');
  const [techPin, setTechPin] = useState('');
  const [creatingTech, setCreatingTech] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<{
    name: string;
    pin: string;
  } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const [techPinInputs, setTechPinInputs] = useState<Record<string, string>>({});
  const [busyTechId, setBusyTechId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [workshopPinInput, setWorkshopPinInput] = useState('');
  const [savingWorkshopPin, setSavingWorkshopPin] = useState(false);
  const [workshopPinFeedback, setWorkshopPinFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [techFeedback, setTechFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    pin?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showWorkshopPin, setShowWorkshopPin] = useState(false);
  const [revealedTechPins, setRevealedTechPins] = useState<Record<string, boolean>>({});

  // Dirección oficial editable del taller (usada globalmente en entregas y etiquetas UPS)
  const [workshopAddress, setWorkshopAddress] = useState<WorkshopAddress>(
    DEFAULT_WORKSHOP_ADDRESS
  );
  const [addrFacilityName, setAddrFacilityName] = useState(
    DEFAULT_WORKSHOP_ADDRESS.facilityName
  );
  const [addrStreet, setAddrStreet] = useState(DEFAULT_WORKSHOP_ADDRESS.streetAddress);
  const [addrCity, setAddrCity] = useState(DEFAULT_WORKSHOP_ADDRESS.city);
  const [addrState, setAddrState] = useState(DEFAULT_WORKSHOP_ADDRESS.state);
  const [addrZip, setAddrZip] = useState(DEFAULT_WORKSHOP_ADDRESS.zipCode);
  const [addrPhone, setAddrPhone] = useState(DEFAULT_WORKSHOP_ADDRESS.phone || '');
  const [addrHours, setAddrHours] = useState(DEFAULT_WORKSHOP_ADDRESS.hours || '');
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressSectionOpen, setAddressSectionOpen] = useState(false);
  const [addressFeedback, setAddressFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Correo de Publicidad de la Compañía (para enviar avisos de mantenimiento al cliente)
  const [marketingConfig, setMarketingConfig] = useState<MarketingEmailConfig>(
    DEFAULT_MARKETING_EMAIL_CONFIG
  );
  const [marketingSectionOpen, setMarketingSectionOpen] = useState(false);
  const [marketingEmailInput, setMarketingEmailInput] = useState('');
  const [senderNameInput, setSenderNameInput] = useState('UniversSolder Workshop');
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [showAdvancedSmtp, setShowAdvancedSmtp] = useState(false);
  const [smtpHostInput, setSmtpHostInput] = useState('');
  const [smtpPortInput, setSmtpPortInput] = useState('');
  const [smtpUserInput, setSmtpUserInput] = useState('');
  const [smtpSecureInput, setSmtpSecureInput] = useState(false);
  const [savingMarketing, setSavingMarketing] = useState(false);
  const [marketingFeedback, setMarketingFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadMasterData = useCallback(async () => {
    if (!isMaster) return;
    setLoading(true);
    try {
      const [techRes, ordersRes, archivedRes, addrRes, marketingRes, notifRes] =
        await Promise.all([
          apiFetch<MasterAdminData>('/api/master-admin/technicians'),
          apiFetch<{ orders: RepairOrder[]; versionSig?: string }>('/api/orders?scope=all'),
          apiFetch<{ orders: RepairOrder[]; versionSig?: string }>('/api/orders?scope=archived').catch(
            () => ({ orders: [] as RepairOrder[], versionSig: undefined })
          ),
          apiFetch<{ address: WorkshopAddress }>('/api/workshop-address').catch(
            () => ({
              address: DEFAULT_WORKSHOP_ADDRESS,
            })
          ),
          apiFetch<{ config: MarketingEmailConfig }>(
            '/api/master-admin/marketing-email'
          ).catch(() => ({ config: DEFAULT_MARKETING_EMAIL_CONFIG })),
          apiFetch<{ unreadCount: number }>(
            '/api/master-admin/notifications'
          ).catch(() => ({ unreadCount: 0 })),
        ]);
      setData(techRes);
      globalVersionSigRef.current = ordersRes.versionSig ?? null;
      archivedVersionSigRef.current = archivedRes.versionSig ?? null;
      setGlobalOrders(ordersRes.orders);
      setArchivedOrders(archivedRes.orders);
      setUnreadNotifications(notifRes.unreadCount ?? 0);
      if (addrRes.address) {
        setWorkshopAddress(addrRes.address);
        setAddrFacilityName(addrRes.address.facilityName);
        setAddrStreet(addrRes.address.streetAddress);
        setAddrCity(addrRes.address.city);
        setAddrState(addrRes.address.state);
        setAddrZip(addrRes.address.zipCode);
        setAddrPhone(addrRes.address.phone || '');
        setAddrHours(addrRes.address.hours || '');
      }
      if (marketingRes.config) {
        setMarketingConfig(marketingRes.config);
        setMarketingEmailInput(marketingRes.config.marketingEmail || '');
        setSenderNameInput(
          marketingRes.config.senderName || 'UniversSolder Workshop'
        );
        setSmtpHostInput(marketingRes.config.smtpHost || '');
        setSmtpPortInput(
          marketingRes.config.smtpHost && marketingRes.config.smtpPort
            ? String(marketingRes.config.smtpPort)
            : ''
        );
        setSmtpUserInput(marketingRes.config.smtpUser || '');
        setSmtpSecureInput(Boolean(marketingRes.config.smtpSecure));
      }
    } finally {
      setLoading(false);
    }
  }, [isMaster]);

  const silentRefreshMasterOrders = useCallback(async () => {
    if (!isMaster) return;
    try {
      const globalParam =
        globalVersionSigRef.current !== null
          ? `&sinceSig=${encodeURIComponent(globalVersionSigRef.current)}`
          : '';
      const archivedParam =
        archivedVersionSigRef.current !== null
          ? `&sinceSig=${encodeURIComponent(archivedVersionSigRef.current)}`
          : '';
      const [ordersRes, archivedRes] = await Promise.all([
        apiFetch<{ unchanged?: boolean; orders?: RepairOrder[]; versionSig?: string }>(
          `/api/orders?scope=all${globalParam}`
        ),
        apiFetch<{ unchanged?: boolean; orders?: RepairOrder[]; versionSig?: string }>(
          `/api/orders?scope=archived${archivedParam}`
        ).catch(() => null),
      ]);
      if (!ordersRes.unchanged && ordersRes.orders) {
        globalVersionSigRef.current = ordersRes.versionSig ?? null;
        setGlobalOrders(ordersRes.orders);
      }
      if (archivedRes && !archivedRes.unchanged && archivedRes.orders) {
        archivedVersionSigRef.current = archivedRes.versionSig ?? null;
        setArchivedOrders(archivedRes.orders);
      }
    } catch {
      // ignora errores transitorios en refresco silencioso
    }
  }, [isMaster]);

  useEffect(() => {
    void loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    if (!isMaster) return;
    return subscribeToOrdersSync({
      onSync: () => void silentRefreshMasterOrders(),
      intervalMs: 5000,
    });
  }, [isMaster, silentRefreshMasterOrders]);

  const refreshUnreadNotifications = useCallback(async () => {
    if (!isMaster) return;
    try {
      const notifRes = await apiFetch<{ unreadCount: number }>(
        '/api/master-admin/notifications'
      );
      setUnreadNotifications(notifRes.unreadCount ?? 0);
    } catch {
      // Ignorar fallo transitorio de conteo
    }
  }, [isMaster]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard no disponible
    }
  }

  async function handleChangeMasterPin(e: React.FormEvent) {
    e.preventDefault();
    setMasterPinFeedback(null);

    if (newMasterPin !== confirmMasterPin) {
      setMasterPinFeedback({
        type: 'error',
        text: t(
          'El nuevo PIN y su confirmación no coinciden.',
          'New PIN and confirmation do not match.'
        ),
      });
      return;
    }

    setSavingMasterPin(true);
    try {
      await apiFetch<{ message: string }>('/api/master-admin/pin', {
        method: 'PATCH',
        body: JSON.stringify({
          target: 'MASTER_ADMIN',
          currentPin: currentMasterPin,
          newPin: newMasterPin,
        }),
      });
      setMasterPinFeedback({
        type: 'success',
        text: t(
          'PIN del Admin Máster actualizado correctamente.',
          'Master Admin PIN updated successfully.'
        ),
      });
      setCurrentMasterPin('');
      setNewMasterPin('');
      setConfirmMasterPin('');
      await loadMasterData();
    } catch (err) {
      setMasterPinFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo cambiar el PIN del Admin Máster.',
                'Could not update Master Admin PIN.'
              ),
      });
    } finally {
      setSavingMasterPin(false);
    }
  }

  async function handleCreateTechnician(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreatedBanner(null);
    setCreatingTech(true);
    try {
      const res = await apiFetch<{
        technician: UserProfile;
        assignedPin: string;
      }>('/api/master-admin/technicians', {
        method: 'POST',
        body: JSON.stringify({
          name: techName,
          phone: techPhone || undefined,
          specialty: techSpecialty || undefined,
          pin: techPin.trim() || undefined,
        }),
      });
      setCreatedBanner({
        name: res.technician.name,
        pin: res.assignedPin,
      });
      setTechName('');
      setTechPhone('');
      setTechSpecialty('');
      setTechPin('');
      await loadMasterData();
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : t('No se pudo registrar al técnico.', 'Could not create technician.')
      );
    } finally {
      setCreatingTech(false);
    }
  }

  async function handleUpdateTechPin(
    technicianId: string,
    options: { autoGenerate?: boolean } = {}
  ) {
    setTechFeedback(null);
    const manualPin = (techPinInputs[technicianId] || '').trim();
    if (!options.autoGenerate && !/^\d{6}$/.test(manualPin)) {
      setTechFeedback({
        type: 'error',
        text: t(
          'Ingresa exactamente 6 dígitos numéricos o usa "Generar PIN".',
          'Enter exactly 6 digits or click "Generate PIN".'
        ),
      });
      return;
    }

    setBusyTechId(technicianId);
    try {
      const res = await apiFetch<{ message: string; assignedPin: string }>(
        '/api/master-admin/pin',
        {
          method: 'PATCH',
          body: JSON.stringify({
            target: 'TECHNICIAN',
            technicianId,
            ...(options.autoGenerate ? { autoGenerate: true } : { newPin: manualPin }),
          }),
        }
      );
      setTechPinInputs((prev) => ({ ...prev, [technicianId]: '' }));
      setTechFeedback({
        type: 'success',
        text: t(
          `PIN del técnico actualizado correctamente. PIN: ${res.assignedPin}`,
          `Technician PIN updated successfully. PIN: ${res.assignedPin}`
        ),
        pin: res.assignedPin,
      });
      await loadMasterData();
    } catch (err) {
      setTechFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar el PIN.', 'Could not update PIN.'),
      });
    } finally {
      setBusyTechId(null);
    }
  }

  async function handleToggleActive(tech: UserProfile) {
    setBusyTechId(tech.id);
    setTechFeedback(null);
    try {
      await apiFetch(`/api/master-admin/technicians/${encodeURIComponent(tech.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: tech.isActive === false }),
      });
      await loadMasterData();
    } catch (err) {
      setTechFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo cambiar el estado.', 'Could not update status.'),
      });
    } finally {
      setBusyTechId(null);
    }
  }

  async function handleUpdateWorkshopPin(e: React.FormEvent) {
    e.preventDefault();
    setWorkshopPinFeedback(null);
    if (!/^\d{6}$/.test(workshopPinInput.trim())) {
      setWorkshopPinFeedback({
        type: 'error',
        text: t('Ingresa exactamente 6 dígitos numéricos.', 'Enter exactly 6 digits.'),
      });
      return;
    }
    setSavingWorkshopPin(true);
    try {
      const res = await apiFetch<{ message: string; assignedPin: string }>(
        '/api/master-admin/pin',
        {
          method: 'PATCH',
          body: JSON.stringify({
            target: 'WORKSHOP_TECH',
            newPin: workshopPinInput.trim(),
          }),
        }
      );
      setWorkshopPinFeedback({
        type: 'success',
        text: t(
          `PIN general de técnicos actualizado. PIN: ${res.assignedPin}`,
          `General technician PIN updated. PIN: ${res.assignedPin}`
        ),
      });
      setWorkshopPinInput('');
      await loadMasterData();
    } catch (err) {
      setWorkshopPinFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo actualizar el PIN de técnicos.', 'Could not update technician PIN.'),
      });
    } finally {
      setSavingWorkshopPin(false);
    }
  }

  async function handleSaveWorkshopAddress(e: React.FormEvent) {
    e.preventDefault();
    setAddressFeedback(null);
    setSavingAddress(true);
    try {
      const res = await apiFetch<{ address: WorkshopAddress; message: string }>(
        '/api/master-admin/workshop-address',
        {
          method: 'PATCH',
          body: JSON.stringify({
            facilityName: addrFacilityName,
            streetAddress: addrStreet,
            city: addrCity,
            state: addrState,
            zipCode: addrZip,
            phone: addrPhone || undefined,
            hours: addrHours || undefined,
          }),
        }
      );
      setWorkshopAddress(res.address);
      setAddrFacilityName(res.address.facilityName);
      setAddrStreet(res.address.streetAddress);
      setAddrCity(res.address.city);
      setAddrState(res.address.state);
      setAddrZip(res.address.zipCode);
      setAddrPhone(res.address.phone || '');
      setAddrHours(res.address.hours || '');
      setAddressFeedback({
        type: 'success',
        text: t(
          'Dirección oficial del taller actualizada. Todas las entregas, recibos y etiquetas UPS usarán esta ubicación.',
          'Official workshop address updated. All drop-offs, receipts, and UPS labels will use this location.'
        ),
      });
    } catch (err) {
      setAddressFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo actualizar la dirección oficial del taller.',
                'Could not update official workshop address.'
              ),
      });
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleSaveMarketingEmail(e: React.FormEvent) {
    e.preventDefault();
    setMarketingFeedback(null);
    setSavingMarketing(true);
    try {
      const hasCustomHost = Boolean(smtpHostInput.trim());
      const parsedPort = smtpPortInput.trim() ? Number(smtpPortInput.trim()) : undefined;
      const res = await apiFetch<{
        config: MarketingEmailConfig;
        message: string;
      }>('/api/master-admin/marketing-email', {
        method: 'PATCH',
        body: JSON.stringify({
          marketingEmail: marketingEmailInput.trim(),
          senderName: senderNameInput.trim() || undefined,
          smtpHost: hasCustomHost ? smtpHostInput.trim() : undefined,
          smtpPort:
            hasCustomHost && parsedPort && !Number.isNaN(parsedPort) && parsedPort > 0
              ? parsedPort
              : undefined,
          smtpSecure: hasCustomHost ? smtpSecureInput : false,
          smtpUser: smtpUserInput.trim() || undefined,
          smtpPassword: smtpPasswordInput.trim() || undefined,
        }),
      });
      setMarketingConfig(res.config);
      setMarketingEmailInput(res.config.marketingEmail);
      setSenderNameInput(res.config.senderName);
      setSmtpPasswordInput('');
      setMarketingFeedback({
        type: 'success',
        text: t(
          `Correo de publicidad guardado (${res.config.marketingEmail}). Se usará para enviar los avisos de mantenimiento a los clientes.`,
          `Company publicity email saved (${res.config.marketingEmail}). It will be used to send client maintenance notices.`
        ),
      });
    } catch (err) {
      setMarketingFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo guardar el correo de publicidad.',
                'Could not save company publicity email.'
              ),
      });
    } finally {
      setSavingMarketing(false);
    }
  }

  async function handleDeleteAccount(account: UserProfile) {
    setBusyTechId(account.id);
    setTechFeedback(null);
    try {
      const res = await apiFetch<{
        message: string;
        firebaseAuthDeleted: boolean;
      }>(`/api/master-admin/technicians/${encodeURIComponent(account.id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      setTechFeedback({
        type: res.firebaseAuthDeleted ? 'success' : 'error',
        text: res.firebaseAuthDeleted
          ? t(
              `Cuenta de ${account.name} eliminada permanentemente.`,
              `${account.name}'s account has been permanently deleted.`
            )
          : res.message,
      });
      await loadMasterData();
    } catch (err) {
      setTechFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo eliminar la cuenta.', 'Could not delete account.'),
      });
    } finally {
      setBusyTechId(null);
    }
  }

  if (authLoading) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        {t('Verificando acceso de Admin Máster...', 'Verifying Master Admin access...')}
      </div>
    );
  }

  if (!isMaster) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-kickoff sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-2xl font-black text-slate-950">
          {t('Acceso Restringido — Portal Admin Máster', 'Restricted — Master Admin Portal')}
        </h1>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
        >
          <KeyRound className="h-4 w-4" />
          {t('Ir al Acceso con PIN', 'Go to PIN Login')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col gap-3 rounded-3xl bg-slate-950 p-4 text-white shadow-kickoff md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-4 md:p-8">
        <div>
          <h1 className="text-xl font-black tracking-tight md:text-3xl">
            {t('Portal Admin Máster', 'Master Admin Portal')}
          </h1>
          {user?.email && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 md:mt-2 md:px-3 md:py-1 md:text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-snap-green" />
              {user.email}
            </p>
          )}
        </div>

        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible md:pb-0">
          {masterPushPerm !== 'unsupported' && masterPushPerm !== 'denied' && (
            <button
              type="button"
              disabled={masterPushBusy}
              onClick={() => void handleToggleMasterPhonePush()}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-extrabold transition disabled:opacity-60 md:gap-2 md:px-4 md:py-3 ${
                masterPushSubscribed
                  ? 'border border-snap-green bg-snap-green/20 text-snap-green hover:bg-snap-green hover:text-slate-950'
                  : 'border border-amber-400/60 bg-amber-400/15 text-amber-200 hover:bg-snap-green hover:text-slate-950'
              }`}
            >
              <BellRing className="h-4 w-4" />
              {masterPushBusy
                ? t('Guardando...', 'Saving...')
                : masterPushSubscribed
                  ? t('Push Activo', 'Push Active')
                  : t('Activar Push en Teléfono', 'Enable Phone Push')}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setActiveView((prev) =>
                prev === 'notifications' ? 'management' : 'notifications'
              )
            }
            className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-extrabold transition md:gap-2 md:px-4 md:py-3 ${
              activeView === 'notifications'
                ? 'border border-snap-green bg-white text-slate-950'
                : 'border border-white/25 bg-white/10 text-white hover:bg-snap-green hover:text-slate-950'
            }`}
          >
            <BellRing className="h-4 w-4" />
            {activeView === 'notifications'
              ? t('Volver al Panel', 'Back to Panel')
              : t('Notificaciones', 'Notifications')}
            {unreadNotifications > 0 && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white">
                {unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setActiveView((prev) => (prev === 'orders' ? 'management' : 'orders'))
            }
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-snap-green px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white md:gap-2 md:px-5 md:py-3"
          >
            {activeView === 'orders' ? (
              <>
                <ArrowLeft className="h-4 w-4" />
                {t('Volver al Panel', 'Back to Panel')}
              </>
            ) : (
              <>
                <ClipboardList className="h-4 w-4" />
                {t('Órdenes', 'Orders')} ({globalOrders.length})
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setActiveView((prev) =>
                prev === 'archived' ? 'management' : 'archived'
              )
            }
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-extrabold transition md:gap-2 md:px-4 md:py-3 ${
              activeView === 'archived'
                ? 'border border-snap-green bg-white text-slate-950'
                : 'border border-white/25 bg-white/10 text-white hover:bg-snap-green hover:text-slate-950'
            }`}
          >
            <Archive className="h-4 w-4" />
            {activeView === 'archived'
              ? t('Volver al Panel', 'Back to Panel')
              : `${t('Archivadas', 'Archived')} (${archivedOrders.length})`}
          </button>
          <Link
            href="/admin"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/20 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/10 md:gap-2 md:px-4 md:py-3"
          >
            <Wrench className="h-4 w-4" />
            {t('Portal Taller', 'Workshop Portal')}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {activeView === 'notifications' ? (
        <MasterNotificationsPanel
          onUnreadCountChange={setUnreadNotifications}
          onOrderUpdated={(updated) => {
            globalVersionSigRef.current = null;
            setGlobalOrders((prev) =>
              prev.map((o) => (o.orderNumber === updated.orderNumber ? updated : o))
            );
          }}
          onConfigureMarketingEmail={() => {
            setActiveView('management');
            setMarketingSectionOpen(true);
            setTimeout(() => {
              document
                .getElementById('marketing-email-section')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
          }}
        />
      ) : activeView === 'archived' ? (
        <MasterArchivedOrdersPanel
          orders={archivedOrders}
          workshopAddress={workshopAddress}
          loading={loading}
          onArchivedOrdersChange={(next) => {
            archivedVersionSigRef.current = null;
            setArchivedOrders(next);
          }}
          onOrderRestored={(restored) => {
            globalVersionSigRef.current = null;
            archivedVersionSigRef.current = null;
            setGlobalOrders((prev) => [
              restored,
              ...prev.filter((o) => o.orderNumber !== restored.orderNumber),
            ]);
            void refreshUnreadNotifications();
          }}
        />
      ) : activeView === 'orders' ? (
        <MasterGlobalOrdersPanel
          orders={globalOrders}
          technicians={data?.technicians ?? []}
          workshopAddress={workshopAddress}
          loading={loading}
          onOrdersChange={(next) => {
            globalVersionSigRef.current = null;
            setGlobalOrders(next);
          }}
          onOrderArchived={(archivedOrder) => {
            globalVersionSigRef.current = null;
            archivedVersionSigRef.current = null;
            setArchivedOrders((prev) => [
              archivedOrder,
              ...prev.filter((o) => o.orderNumber !== archivedOrder.orderNumber),
            ]);
            void refreshUnreadNotifications();
          }}
          onOrderDeleted={() => {
            globalVersionSigRef.current = null;
            void refreshUnreadNotifications();
          }}
        />
      ) : (
        <>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-12">
        <MobileCollapsibleCard
          title={t('PINs de Acceso (Máster y General)', 'Access PINs (Master & General)')}
          icon={
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
              <Lock className="h-4 w-4" />
            </span>
          }
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-kickoff md:p-6 lg:col-span-5"
        >
          <div className="hidden items-center gap-2.5 md:flex">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
              <Lock className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-extrabold text-slate-950">
              {t('Cambiar PIN del Admin Máster', 'Change Master Admin PIN')}
            </h2>
          </div>

          <form onSubmit={handleChangeMasterPin} className="mt-5 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('PIN actual (6 dígitos)', 'Current PIN (6 digits)')}
              </label>
              <div className="relative">
                <input
                  type={showMasterPinFields ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={currentMasterPin}
                  onChange={(e) =>
                    setCurrentMasterPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-widest outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                />
                <button
                  type="button"
                  onClick={() => setShowMasterPinFields((v) => !v)}
                  aria-label={
                    showMasterPinFields
                      ? t('Ocultar PIN', 'Hide PIN')
                      : t('Mostrar PIN', 'Show PIN')
                  }
                  className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  {showMasterPinFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Nuevo PIN (6 dígitos)', 'New PIN (6 digits)')}
                </label>
                <div className="relative">
                  <input
                    type={showMasterPinFields ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={newMasterPin}
                    onChange={(e) =>
                      setNewMasterPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-widest outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPinFields((v) => !v)}
                    aria-label={
                      showMasterPinFields
                        ? t('Ocultar PIN', 'Hide PIN')
                        : t('Mostrar PIN', 'Show PIN')
                    }
                    className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showMasterPinFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Confirmar PIN', 'Confirm PIN')}
                </label>
                <div className="relative">
                  <input
                    type={showMasterPinFields ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={confirmMasterPin}
                    onChange={(e) =>
                      setConfirmMasterPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-widest outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPinFields((v) => !v)}
                    aria-label={
                      showMasterPinFields
                        ? t('Ocultar PIN', 'Hide PIN')
                        : t('Mostrar PIN', 'Show PIN')
                    }
                    className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showMasterPinFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {masterPinFeedback && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                  masterPinFeedback.type === 'success'
                    ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {masterPinFeedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={savingMasterPin}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-950 py-3 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {savingMasterPin
                ? t('Guardando PIN...', 'Saving PIN...')
                : t('Actualizar PIN Admin Máster', 'Update Master Admin PIN')}
            </button>
          </form>

          {/* PIN general de acceso para que los técnicos puedan Iniciar Sesión o Crear Cuenta */}
          <form
            onSubmit={handleUpdateWorkshopPin}
            className="mt-6 space-y-3 border-t border-slate-100 pt-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              {t('PIN General de Técnicos (6 dígitos)', 'General Technician PIN (6 digits)')}
            </p>

            {/* Campo visor del PIN General asignado (solo visible para Admin Máster con botón de ojo) */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-snap-green-dark" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('PIN General Actual', 'Current General PIN')}
                  </p>
                  <p className="font-mono text-sm font-black tracking-widest text-slate-950">
                    {data?.workshopTechPin
                      ? showWorkshopPin
                        ? data.workshopTechPin
                        : '••••••'
                      : t('Guarda uno nuevo para verlo', 'Save a new one to view')}
                  </p>
                </div>
              </div>
              {data?.workshopTechPin && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowWorkshopPin((prev) => !prev)}
                    title={
                      showWorkshopPin
                        ? t('Ocultar PIN general', 'Hide general PIN')
                        : t('Mostrar PIN general', 'Show general PIN')
                    }
                    aria-label={
                      showWorkshopPin
                        ? t('Ocultar PIN general', 'Hide general PIN')
                        : t('Mostrar PIN general', 'Show general PIN')
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                  >
                    {showWorkshopPin ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText('workshopPin', data.workshopTechPin || '')
                    }
                    title={t('Copiar PIN general', 'Copy general PIN')}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                  >
                    {copiedKey === 'workshopPin' ? (
                      <Check className="h-3.5 w-3.5 text-snap-green-dark" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={workshopPinInput}
                onChange={(e) =>
                  setWorkshopPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder={t('Nuevo PIN (6 díg.)', 'New PIN (6 digits)')}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tracking-widest outline-none focus:border-snap-green"
              />
              <button
                type="button"
                onClick={() => setWorkshopPinInput(generateClientSixDigits())}
                className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:border-snap-green"
              >
                {t('Generar', 'Auto')}
              </button>
              <button
                type="submit"
                disabled={savingWorkshopPin}
                className="shrink-0 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                {t('Guardar', 'Save')}
              </button>
            </div>
            {workshopPinFeedback && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  workshopPinFeedback.type === 'success'
                    ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {workshopPinFeedback.text}
              </div>
            )}
          </form>
        </MobileCollapsibleCard>

        <MobileCollapsibleCard
          title={t('Añadir Nuevo Técnico', 'Add New Technician')}
          icon={
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
              <UserPlus className="h-4 w-4" />
            </span>
          }
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-kickoff md:p-6 lg:col-span-7"
        >
          <div className="hidden items-center gap-2.5 md:flex">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
              <UserPlus className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-extrabold text-slate-950">
              {t('Añadir Nuevo Técnico', 'Add New Technician')}
            </h2>
          </div>

          <form onSubmit={handleCreateTechnician} className="mt-5 space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Nombre completo *', 'Full name *')}
                </label>
                <input
                  type="text"
                  required
                  value={techName}
                  onChange={(e) => setTechName(e.target.value)}
                  placeholder={t('Nombre del técnico', 'Technician name')}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Especialidad (opcional)', 'Specialty (optional)')}
                </label>
                <input
                  type="text"
                  value={techSpecialty}
                  onChange={(e) => setTechSpecialty(e.target.value)}
                  placeholder={t('Celulares / Laptops / Consolas', 'Phones / Laptops / Consoles')}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Teléfono (opcional)', 'Phone (optional)')}
                </label>
                <input
                  type="tel"
                  value={techPhone}
                  onChange={(e) => setTechPhone(e.target.value)}
                  placeholder="(402) 555-0188"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t(
                    'PIN de 6 dígitos (vacío para auto-generar)',
                    '6-Digit PIN (blank to auto-generate)'
                  )}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={techPin}
                    onChange={(e) =>
                      setTechPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder={t('Auto (6 dígitos)', 'Auto (6 digits)')}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm tracking-widest outline-none focus:border-snap-green"
                  />
                  <button
                    type="button"
                    onClick={() => setTechPin(generateClientSixDigits())}
                    className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:border-snap-green hover:text-snap-green-dark"
                  >
                    {t('Generar', 'Generate')}
                  </button>
                </div>
              </div>
            </div>

            {createError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                {createError}
              </div>
            )}

            {createdBanner && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-snap-green bg-snap-green-soft px-4 py-3 text-xs">
                <div>
                  <p className="font-extrabold text-slate-950">
                    {t(
                      `¡Técnico registrado! Entrega este PIN de 6 dígitos a ${createdBanner.name} para que cree su cuenta con su correo:`,
                      `Technician added! Share this 6-digit PIN with ${createdBanner.name} so they can create their account with their email:`
                    )}
                  </p>
                  <p className="mt-0.5 font-mono text-base font-black text-snap-green-deep">
                    PIN: {createdBanner.pin} · {createdBanner.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'created',
                      `UniversSolder\n${t('Técnico', 'Technician')}: ${createdBanner.name}\nPIN: ${createdBanner.pin}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-900 ring-1 ring-snap-green-border"
                >
                  {copiedKey === 'created' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-snap-green-dark" />{' '}
                      {t('Copiado', 'Copied')}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> {t('Copiar', 'Copy')}
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={creatingTech}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              {creatingTech
                ? t('Creando Técnico...', 'Creating Technician...')
                : t('Crear Técnico y Asignar PIN', 'Create Technician & Assign PIN')}
            </button>
          </form>
        </MobileCollapsibleCard>
      </div>

      {/* Control de Métodos de Entrega Disponibles para Clientes */}
      <FulfillmentMethodsAdminControl defaultOpen={false} />

      {/* Dirección Oficial del Taller (Menú desplegable) */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff sm:p-6">
        <button
          type="button"
          onClick={() => setAddressSectionOpen((v) => !v)}
          aria-expanded={addressSectionOpen}
          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 text-left transition"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
              <MapPin className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-extrabold text-slate-950">
              {t('Dirección Oficial del Taller', 'Official Workshop Address')}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-snap-green-border bg-snap-green-soft/60 px-3.5 py-2 text-xs">
              <p className="font-extrabold text-slate-950">{workshopAddress.facilityName}</p>
              <p className="text-slate-600">
                {workshopAddress.streetAddress} · {formatWorkshopCityStateZip(workshopAddress)}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark">
              {addressSectionOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </div>
        </button>

        {addressSectionOpen && (
          <form
            onSubmit={handleSaveWorkshopAddress}
            className="mt-5 space-y-4 border-t border-slate-100 pt-5"
          >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Nombre del Taller / Sede *', 'Workshop / Facility Name *')}
              </label>
              <input
                type="text"
                required
                value={addrFacilityName}
                onChange={(e) => setAddrFacilityName(e.target.value)}
                placeholder="UniversSolder"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Calle, número y suite *', 'Street address & suite *')}
              </label>
              <input
                type="text"
                required
                value={addrStreet}
                onChange={(e) => setAddrStreet(e.target.value)}
                placeholder="1412 Farnam St, Suite 300"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Ciudad *', 'City *')}
              </label>
              <input
                type="text"
                required
                value={addrCity}
                onChange={(e) => setAddrCity(e.target.value)}
                placeholder="Omaha"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Estado *', 'State *')}
                </label>
                <input
                  type="text"
                  required
                  value={addrState}
                  onChange={(e) => setAddrState(e.target.value.toUpperCase())}
                  placeholder="NE"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm uppercase outline-none focus:border-snap-green"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Código Postal (ZIP) *', 'ZIP Code *')}
                </label>
                <input
                  type="text"
                  required
                  value={addrZip}
                  onChange={(e) => setAddrZip(e.target.value)}
                  placeholder="68102"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-snap-green"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Teléfono del Taller (opcional)', 'Workshop Phone (optional)')}
              </label>
              <input
                type="tel"
                value={addrPhone}
                onChange={(e) => setAddrPhone(e.target.value)}
                placeholder="(402) 555-0199"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Horario de Atención (opcional)', 'Business Hours (optional)')}
              </label>
              <input
                type="text"
                value={addrHours}
                onChange={(e) => setAddrHours(e.target.value)}
                placeholder={t(
                  'Lun - Sáb · 9:00 AM - 6:30 PM CST',
                  'Mon - Sat · 9:00 AM - 6:30 PM CST'
                )}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>
          </div>

          {addressFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                addressFeedback.type === 'success'
                  ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {addressFeedback.text}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingAddress}
              className="inline-flex items-center gap-2 rounded-2xl bg-snap-green px-6 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              <MapPin className="h-4 w-4" />
              {savingAddress
                ? t('Guardando dirección...', 'Saving address...')
                : t('Guardar Dirección Oficial del Taller', 'Save Official Workshop Address')}
            </button>
          </div>
        </form>
        )}
      </div>

      {/* Correo de Publicidad de la Compañía (Menú desplegable) */}
      <div
        id="marketing-email-section"
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff sm:p-6"
      >
        <button
          type="button"
          onClick={() => setMarketingSectionOpen((v) => !v)}
          aria-expanded={marketingSectionOpen}
          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 text-left transition"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
              <Mail className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-extrabold text-slate-950">
              {t('Correo de Publicidad de la Compañía', 'Company Publicity Email')}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-snap-green-border bg-snap-green-soft/60 px-3.5 py-2 text-xs">
              <p className="font-extrabold text-slate-950">
                {marketingConfig.marketingEmail
                  ? marketingConfig.marketingEmail
                  : t('Sin correo configurado aún', 'No email configured yet')}
              </p>
              <p className="text-[11px] text-slate-600">
                {marketingConfig.hasSmtpPassword
                  ? t('Envío automático SMTP activo', 'Automatic SMTP dispatch active')
                  : t(
                      'Agrega clave de aplicación SMTP para envío automático',
                      'Add an SMTP App Password for automatic dispatch'
                    )}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark">
              {marketingSectionOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </div>
        </button>

        {marketingSectionOpen && (
          <form
            onSubmit={handleSaveMarketingEmail}
            className="mt-5 space-y-4 border-t border-slate-100 pt-5"
          >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Correo de Publicidad *', 'Company Publicity Email *')}
              </label>
              <input
                type="email"
                required
                value={marketingEmailInput}
                onChange={(e) => setMarketingEmailInput(e.target.value)}
                placeholder={t('publicidad@tuempresa.com', 'marketing@yourcompany.com')}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Nombre del Remitente', 'Sender Display Name')}
              </label>
              <input
                type="text"
                value={senderNameInput}
                onChange={(e) => setSenderNameInput(e.target.value)}
                placeholder="UniversSolder Workshop"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t(
                  'Contraseña de Aplicación SMTP (opcional)',
                  'SMTP App Password (optional)'
                )}
              </label>
              <div className="relative">
                <input
                  type={showSmtpPassword ? 'text' : 'password'}
                  value={smtpPasswordInput}
                  onChange={(e) => setSmtpPasswordInput(e.target.value)}
                  placeholder={
                    marketingConfig.hasSmtpPassword
                      ? t('•••••••• (guardada · escribir para cambiar)', '•••••••• (saved · enter to replace)')
                      : t('Clave de aplicación Gmail / Outlook / SMTP', 'Gmail / Outlook / SMTP App Password')
                  }
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 text-sm outline-none focus:border-snap-green"
                />
                <button
                  type="button"
                  onClick={() => setShowSmtpPassword((v) => !v)}
                  aria-label={
                    showSmtpPassword
                      ? t('Ocultar contraseña', 'Hide password')
                      : t('Mostrar contraseña', 'Show password')
                  }
                  className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  {showSmtpPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedSmtp((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-900"
            >
              {showAdvancedSmtp ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {t(
                'Servidor SMTP personalizado (opcional · Gmail/Outlook se detectan solos)',
                'Custom SMTP server (optional · Gmail/Outlook auto-detected)'
              )}
            </button>

            {showAdvancedSmtp && (
              <div className="mt-3 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Servidor SMTP (Host)', 'SMTP Host')}
                  </label>
                  <input
                    type="text"
                    value={smtpHostInput}
                    onChange={(e) => setSmtpHostInput(e.target.value)}
                    placeholder="smtp.tudominio.com"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Puerto', 'Port')}
                  </label>
                  <input
                    type="number"
                    value={smtpPortInput}
                    onChange={(e) => setSmtpPortInput(e.target.value)}
                    placeholder="587"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {t('Usuario SMTP (si difiere)', 'SMTP User (if different)')}
                  </label>
                  <input
                    type="text"
                    value={smtpUserInput}
                    onChange={(e) => setSmtpUserInput(e.target.value)}
                    placeholder={marketingEmailInput || 'user@domain.com'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-snap-green"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 sm:col-span-3">
                  <input
                    type="checkbox"
                    checked={smtpSecureInput}
                    onChange={(e) => setSmtpSecureInput(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  {t(
                    'Usar SSL/TLS directo (solo puerto 465 · el puerto 587 usa STARTTLS automático)',
                    'Use direct SSL/TLS (port 465 only · port 587 uses automatic STARTTLS)'
                  )}
                </label>
              </div>
            )}
          </div>

          {marketingFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                marketingFeedback.type === 'success'
                  ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {marketingFeedback.text}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingMarketing}
              className="inline-flex items-center gap-2 rounded-2xl bg-slate-950 px-6 py-3 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-60"
            >
              <Mail className="h-4 w-4" />
              {savingMarketing
                ? t('Guardando correo...', 'Saving email...')
                : t('Guardar Correo de Publicidad', 'Save Publicity Email')}
            </button>
          </div>
        </form>
        )}
      </div>

      <MobileCollapsibleCard
        title={t('Técnicos Registrados y PIN', 'Registered Technicians & PIN')}
        badge={
          <span className="rounded-full bg-snap-green-soft px-2 py-0.5 text-[11px] font-extrabold text-snap-green-dark">
            {data?.technicians.length ?? 0}
          </span>
        }
        icon={
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
            <Wrench className="h-4 w-4" />
          </span>
        }
      >
        <div className="hidden flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 md:flex">
          <h2 className="text-lg font-extrabold text-slate-950">
            {t('Técnicos Registrados y Control de PIN', 'Registered Technicians & PIN Control')} (
            {data?.technicians.length ?? 0})
          </h2>
        </div>

        {techFeedback && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs font-bold ${
              techFeedback.type === 'success'
                ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <span>{techFeedback.text}</span>
            {techFeedback.pin && (
              <button
                type="button"
                onClick={() => void copyText('updatedPin', techFeedback.pin || '')}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-900 ring-1 ring-snap-green-border"
              >
                {copiedKey === 'updatedPin' ? (
                  <>
                    <Check className="h-3 w-3 text-snap-green-dark" /> {t('Copiado', 'Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> {t('Copiar PIN', 'Copy PIN')}
                  </>
                )}
              </button>
            )}
          </div>
        )}

        <div className="mt-4 divide-y divide-slate-100">
          {(data?.technicians ?? []).map((tech) => {
            const active = tech.isActive !== false;
            const isBusy = busyTechId === tech.id;
            return (
              <div
                key={tech.id}
                className="flex flex-col justify-between gap-4 py-4 md:flex-row md:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-extrabold text-slate-950">{tech.name}</p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        active
                          ? 'bg-snap-green-soft text-snap-green-dark'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {active ? t('Activo', 'Active') : t('Suspendido', 'Suspended')}
                    </span>
                    {!tech.email?.trim() && !tech.phone?.trim() && !tech.firebaseUid ? (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        {t('Pendiente de crear usuario', 'Pending account setup')}
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-700">
                        {tech.authProvider === 'google'
                          ? 'Google'
                          : tech.authProvider === 'phone'
                            ? t('Teléfono', 'Phone')
                            : tech.authProvider === 'anonymous'
                              ? t('Anónimo', 'Anonymous')
                              : t('Correo verificado', 'Email verified')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {tech.email?.trim()
                      ? `${t('Correo:', 'Email:')} ${tech.email}`
                      : tech.phone?.trim()
                        ? `${t('Teléfono:', 'Phone:')} ${tech.phone}`
                        : tech.authProvider === 'anonymous'
                          ? t('Acceso anónimo vinculado', 'Anonymous access linked')
                          : `${t('Correo:', 'Email:')} ${t('Sin vincular aún', 'Not linked yet')}`}
                    {tech.email?.trim() && tech.phone ? ` · ${tech.phone}` : ''}
                    {tech.specialty ? ` · ${tech.specialty}` : ''}
                  </p>

                  {/* Campo visor de PIN personal asignado al técnico (solo Admin Máster) */}
                  <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-snap-green-dark" />
                    <span className="text-[11px] font-bold text-slate-500">
                      {t('PIN asignado:', 'Assigned PIN:')}
                    </span>
                    {tech.assignedPin ? (
                      <>
                        <span className="font-mono text-xs font-black tracking-widest text-slate-950">
                          {revealedTechPins[tech.id] ? tech.assignedPin : '••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedTechPins((prev) => ({
                              ...prev,
                              [tech.id]: !prev[tech.id],
                            }))
                          }
                          title={
                            revealedTechPins[tech.id]
                              ? t('Ocultar PIN', 'Hide PIN')
                              : t('Mostrar PIN', 'Show PIN')
                          }
                          aria-label={
                            revealedTechPins[tech.id]
                              ? t('Ocultar PIN', 'Hide PIN')
                              : t('Mostrar PIN', 'Show PIN')
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
                        >
                          {revealedTechPins[tech.id] ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(`pin_${tech.id}`, tech.assignedPin || '')
                          }
                          title={t('Copiar PIN', 'Copy PIN')}
                          className="inline-flex h-6 items-center justify-center rounded-md border border-slate-200 bg-white px-1.5 text-slate-600 transition hover:border-snap-green hover:text-snap-green-dark"
                        >
                          {copiedKey === `pin_${tech.id}` ? (
                            <Check className="h-3 w-3 text-snap-green-dark" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </>
                    ) : tech.hasPersonalPin ? (
                      <span className="text-[11px] font-semibold text-slate-500">
                        {t('Oculto · Reasigna un PIN para verlo', 'Hidden · Reassign PIN to view')}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-500">
                        {t('Usa PIN general', 'Uses general PIN')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={techPinInputs[tech.id] || ''}
                    onChange={(e) =>
                      setTechPinInputs((prev) => ({
                        ...prev,
                        [tech.id]: e.target.value.replace(/\D/g, '').slice(0, 6),
                      }))
                    }
                    placeholder={t('Nuevo PIN (6 díg.)', 'New PIN (6 digits)')}
                    className="w-36 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs tracking-widest outline-none focus:border-snap-green"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleUpdateTechPin(tech.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {t('Cambiar PIN', 'Change PIN')}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleUpdateTechPin(tech.id, { autoGenerate: true })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-50"
                  >
                    {t('Generar PIN', 'Auto PIN')}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(tech)}
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                      active
                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'border-snap-green-border bg-snap-green-soft text-snap-green-dark'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {active ? t('Suspender', 'Suspend') : t('Reactivar', 'Reactivate')}
                  </button>

                  {confirmDeleteId === tech.id ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-2.5 py-1">
                      <span className="text-[11px] font-extrabold text-red-700">
                        {t('¿Eliminar todo acceso?', 'Delete all access?')}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteAccount(tech)}
                        className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-700"
                      >
                        {t('Confirmar', 'Confirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                      >
                        {t('Cancelar', 'Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(tech.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t('Eliminar', 'Delete')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </MobileCollapsibleCard>

      {/* 4. Lista de Usuarios / Clientes Registrados con Eliminación en Firebase Backend */}
      <MobileCollapsibleCard
        title={t('Usuarios / Clientes Registrados', 'Registered Users / Clients')}
        badge={
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
            {data?.clients?.length ?? 0}
          </span>
        }
        icon={
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
            <ShieldCheck className="h-4 w-4" />
          </span>
        }
      >
        <div className="hidden flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 md:flex">
          <h2 className="text-lg font-extrabold text-slate-950">
            {t('Usuarios / Clientes Registrados', 'Registered Users / Clients')} (
            {data?.clients?.length ?? 0})
          </h2>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {(data?.clients ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {t('No hay clientes registrados todavía.', 'No registered clients yet.')}
            </p>
          ) : (
            (data?.clients ?? []).map((client) => {
              const active = client.isActive !== false;
              const isBusy = busyTechId === client.id;
              return (
                <div
                  key={client.id}
                  className="flex flex-col justify-between gap-4 py-4 md:flex-row md:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-extrabold text-slate-950">
                        {client.name}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          active
                            ? 'bg-snap-green-soft text-snap-green-dark'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {active ? t('Activo', 'Active') : t('Suspendido', 'Suspended')}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {client.authProvider}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {client.email?.trim()
                        ? client.email
                        : client.phone?.trim()
                          ? client.phone
                          : t('Acceso anónimo', 'Anonymous access')}
                      {client.email?.trim() && client.phone ? ` · ${client.phone}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(client)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                        active
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-snap-green-border bg-snap-green-soft text-snap-green-dark'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {active ? t('Suspender', 'Suspend') : t('Reactivar', 'Reactivate')}
                    </button>

                    {confirmDeleteId === client.id ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-2.5 py-1">
                        <span className="text-[11px] font-extrabold text-red-700">
                          {t('¿Eliminar cuenta?', 'Delete account?')}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteAccount(client)}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-700"
                        >
                          {t('Confirmar', 'Confirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                        >
                          {t('Cancelar', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(client.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('Eliminar Usuario', 'Delete User')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </MobileCollapsibleCard>
        </>
      )}
    </div>
  );
}

'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  User as UserIcon,
  Wrench,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Lock,
  Mail,
  Phone,
  KeyRound,
  Delete,
  CheckCircle2,
  Zap,
  Eye,
  EyeOff,
  Crown,
  BellRing,
  Smartphone,
  Camera,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import {
  sendFirebasePasswordReset,
  signInWithFirebaseEmail,
} from '@/lib/firebase-client';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import EmailVerificationGate from '@/components/EmailVerificationGate';
import PhoneVerificationGate from '@/components/PhoneVerificationGate';
import FirebaseAuthProvidersBar from '@/components/FirebaseAuthProvidersBar';
import WarrantySeal90Days from '@/components/WarrantySeal90Days';
import type { UserProfile } from '@/types/snapfix';

type FlowStep =
  | 'choose_role'
  | 'client_auth'
  | 'client_verify_email'
  | 'client_verify_phone'
  | 'tech_pin'
  | 'tech_login'
  | 'tech_verify_email'
  | 'master_auth'
  | 'master_verify_email';

interface VerifiedMasterGate {
  masterPinToken: string;
  masterConfigured: boolean;
  masterName?: string;
}

interface VerifiedTechInfo {
  pinToken: string;
  technician: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    specialty?: string;
    hasAccount?: boolean;
  } | null;
}

function sanitizeInternalNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

function extractOrderQueryParam(
  explicitParam: string | null,
  nextPath: string | null,
  key: 'maintenanceOrder'
): string | null {
  if (explicitParam?.trim()) return explicitParam.trim();
  if (!nextPath) return null;
  try {
    const parsed = new URL(nextPath, 'https://snapfix.local');
    const order = parsed.searchParams.get(key);
    return order?.trim() || null;
  } catch {
    return null;
  }
}

function WelcomeAuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const { locale, t } = useLanguage();

  const portalParam = searchParams.get('portal');
  const safeNextPath = useMemo(
    () => sanitizeInternalNextPath(searchParams.get('next')),
    [searchParams]
  );
  const maintenanceOrderParam = useMemo(
    () =>
      extractOrderQueryParam(
        searchParams.get('maintenanceOrder'),
        safeNextPath,
        'maintenanceOrder'
      ),
    [safeNextPath, searchParams]
  );
  const clientRedirectTarget = useMemo(() => {
    if (safeNextPath) return safeNextPath;
    if (maintenanceOrderParam) {
      return `/track/${encodeURIComponent(maintenanceOrderParam)}`;
    }
    return '/dashboard';
  }, [maintenanceOrderParam, safeNextPath]);

  const shouldOpenClientAuth =
    portalParam === 'client' ||
    Boolean(maintenanceOrderParam) ||
    Boolean(safeNextPath?.startsWith('/dashboard'));

  const [step, setStep] = useState<FlowStep>(
    shouldOpenClientAuth ? 'client_auth' : 'choose_role'
  );
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [isMobileDevice, setIsMobileDevice] = useState(false);

  // Cliente: Login o Registro
  const [clientTab, setClientTab] = useState<'login' | 'register'>('login');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPassword, setClientPassword] = useState('');
  const [showClientPassword, setShowClientPassword] = useState(false);

  // Técnico: PIN de 6 dígitos + Login o Crear Cuenta de Técnico
  const [pin, setPin] = useState('');
  const [showPinDigits, setShowPinDigits] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const [verifiedTech, setVerifiedTech] = useState<VerifiedTechInfo | null>(null);
  const [techTab, setTechTab] = useState<'login' | 'register'>('login');
  const [techName, setTechName] = useState('');
  const [techPhone, setTechPhone] = useState('');
  const [techSpecialty, setTechSpecialty] = useState('');
  const [techEmail, setTechEmail] = useState('');
  const [techPassword, setTechPassword] = useState('');
  const [showTechPassword, setShowTechPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [pendingPhoneInitial, setPendingPhoneInitial] = useState('');

  // Restablecer contraseña vía correo
  const [resetMode, setResetMode] = useState<'none' | 'client' | 'tech' | 'master'>('none');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  // Verificación obligatoria de correo para clientes
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [pendingVerifyMode, setPendingVerifyMode] = useState<
    'just_registered' | 'unverified'
  >('just_registered');

  // Admin Máster: Login único (Correo principal + Contraseña + Verificación obligatoria)
  const [masterGate, setMasterGate] = useState<VerifiedMasterGate | null>(null);
  const [masterNameInput, setMasterNameInput] = useState('');
  const [masterEmail, setMasterEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [showMasterPassword, setShowMasterPassword] = useState(false);
  const [masterConfirmPassword, setMasterConfirmPassword] = useState('');
  const [showMasterConfirmPassword, setShowMasterConfirmPassword] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nav = navigator as Navigator & { standalone?: boolean };
    const cap = (window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean };
    }).Capacitor;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      nav.standalone === true ||
      cap?.isNativePlatform?.() === true;
    setIsStandaloneApp(standalone);
    setIsMobileDevice(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);

  const appliedInitialPortalRef = useRef(false);

  useEffect(() => {
    if (shouldOpenClientAuth && !appliedInitialPortalRef.current) {
      appliedInitialPortalRef.current = true;
      setStep('client_auth');
    }
  }, [shouldOpenClientAuth]);

  // Si el usuario llegó desde un enlace del Portal de Clientes / Aviso de Mantenimiento
  // y ya tiene sesión activa (por ejemplo al abrir dentro de la app instalada),
  // continúa automáticamente hacia su destino sin volver a pedir inicio de sesión.
  useEffect(() => {
    if (authLoading || !user || user.emailVerified === false) return;
    if (!shouldOpenClientAuth) return;
    if (user.role === 'CLIENT' && !user.phoneVerified) {
      setPendingPhoneInitial(user.phone || '');
      setStep('client_verify_phone');
      return;
    }
    router.replace(clientRedirectTarget);
  }, [authLoading, clientRedirectTarget, router, shouldOpenClientAuth, user]);

  async function finalizeClientAuth(authedUser?: UserProfile | null) {
    await refreshUser();
    if (authedUser && authedUser.role === 'CLIENT' && !authedUser.phoneVerified) {
      setPendingPhoneInitial(authedUser.phone || clientPhone);
      setStep('client_verify_phone');
      return;
    }
    router.push(clientRedirectTarget);
  }

  useEffect(() => {
    if (step === 'tech_pin') {
      setTimeout(() => pinInputRef.current?.focus(), 60);
    }
  }, [step]);

  function resetToRoleSelect() {
    setStep('choose_role');
    setError(null);
    setPin('');
    setVerifiedTech(null);
    setMasterGate(null);
    setTechPassword('');
    setMasterPassword('');
    setMasterConfirmPassword('');
    setResetMode('none');
    setResetMessage(null);
  }

  async function handleSendPasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setResetSending(true);
    setError(null);
    setResetMessage(null);
    try {
      await sendFirebasePasswordReset(resetEmail);
      const targetEmail = resetEmail.trim().toLowerCase();
      setResetMessage(
        t(
          `Enviamos un correo de restablecimiento a ${targetEmail}. Revisa tu bandeja de entrada o carpeta de spam para elegir una nueva contraseña.`,
          `We sent a password reset email to ${targetEmail}. Check your inbox or spam folder to choose a new password.`
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo enviar el correo de restablecimiento.',
              'Could not send the password reset email.'
            )
      );
    } finally {
      setResetSending(false);
    }
  }

  async function handleClientSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (clientTab === 'login') {
        const fb = await signInWithFirebaseEmail(clientEmail, clientPassword, keepSignedIn);
        if (fb.result && !fb.result.emailVerified) {
          setPendingVerifyEmail(fb.result.email);
          setPendingVerifyMode('unverified');
          setStep('client_verify_email');
          return;
        }

        const loginRes = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'email',
            email: clientEmail,
            password: clientPassword,
            firebaseIdToken: fb.result?.idToken,
            keepSignedIn,
          }),
        });
        await finalizeClientAuth(loginRes.user);
      } else {
        if (clientPhone.replace(/\D/g, '').length < 7) {
          setError(
            t(
              'El número de teléfono es obligatorio (7 a 15 dígitos).',
              'A valid phone number (7 to 15 digits) is required.'
            )
          );
          return;
        }
        // NO crea usuario en Firebase Auth ni en Firestore todavía; envía PIN de verificación de 6 dígitos
        const res = await apiFetch<{
          user?: UserProfile;
          pendingEmail?: string;
          requiresEmailVerification?: boolean;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: clientName,
            email: clientEmail,
            phone: clientPhone,
            password: clientPassword,
            keepSignedIn,
            locale,
          }),
        });

        if (res.requiresEmailVerification) {
          setPendingVerifyEmail(res.pendingEmail || clientEmail.trim().toLowerCase());
          setPendingVerifyMode('just_registered');
          setStep('client_verify_email');
          return;
        }

        await finalizeClientAuth(res.user);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('No se pudo completar el acceso.', 'Could not complete sign in.');
      if (
        msg.toLowerCase().includes('no verificado') ||
        msg.toLowerCase().includes('not verified')
      ) {
        setPendingVerifyEmail(clientEmail.trim().toLowerCase());
        setPendingVerifyMode('unverified');
        setStep('client_verify_email');
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPin(pinValue: string) {
    const cleaned = pinValue.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6 || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<
        | {
            kind: 'MASTER_ADMIN';
            masterPinToken: string;
            masterConfigured: boolean;
            masterName?: string;
          }
        | {
            kind: 'TECHNICIAN';
            pinToken: string;
            technician: {
              id: string;
              name: string;
              email: string;
              phone?: string;
              specialty?: string;
              hasAccount?: boolean;
            } | null;
          }
      >('/api/auth/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: cleaned }),
      });

      if (res.kind === 'MASTER_ADMIN') {
        setMasterGate({
          masterPinToken: res.masterPinToken,
          masterConfigured: res.masterConfigured,
          masterName: res.masterName,
        });
        setMasterNameInput(res.masterName || 'Admin Máster');
        setMasterEmail('');
        setMasterPassword('');
        setMasterConfirmPassword('');
        setResetMode('none');
        setResetMessage(null);
        setStep('master_auth');
        return;
      }

      setVerifiedTech({
        pinToken: res.pinToken,
        technician: res.technician,
      });
      const needsAccountSetup = Boolean(
        res.technician && res.technician.hasAccount === false
      );
      setTechTab(needsAccountSetup ? 'register' : 'login');
      setTechEmail(res.technician?.email || '');
      setTechName(needsAccountSetup ? res.technician?.name || '' : '');
      setTechPhone(needsAccountSetup ? res.technician?.phone || '' : '');
      setTechSpecialty(needsAccountSetup ? res.technician?.specialty || '' : '');
      setTechPassword('');
      setStep('tech_login');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('PIN de 6 dígitos incorrecto.', 'Incorrect 6-digit PIN.')
      );
      setPin('');
      setTimeout(() => pinInputRef.current?.focus(), 60);
    } finally {
      setSubmitting(false);
    }
  }

  function handlePinChange(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    setPin(digits);
    setError(null);
    if (digits.length === 6) {
      void submitPin(digits);
    }
  }

  function handleKeypadDigit(digit: string) {
    if (submitting || pin.length >= 6) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError(null);
    if (next.length === 6) {
      void submitPin(next);
    }
  }

  function handleKeypadBackspace() {
    if (submitting) return;
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  }

  async function handleMasterAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!masterGate) return;
    setSubmitting(true);
    setError(null);

    try {
      const normalizedEmail = masterEmail.trim().toLowerCase();

      if (!masterGate.masterConfigured) {
        if (masterPassword !== masterConfirmPassword) {
          setError(
            t(
              'La contraseña y su confirmación no coinciden.',
              'Password and confirmation do not match.'
            )
          );
          return;
        }

        // NO guarda ni en Firebase Auth ni en Firestore hasta confirmar el correo principal
        const res = await apiFetch<{
          user?: UserProfile;
          pendingEmail?: string;
          requiresEmailVerification?: boolean;
        }>('/api/auth/master-setup', {
          method: 'POST',
          body: JSON.stringify({
            masterPinToken: masterGate.masterPinToken,
            name: masterNameInput,
            email: normalizedEmail,
            password: masterPassword,
            keepSignedIn,
            locale,
          }),
        });

        if (res.requiresEmailVerification) {
          setPendingVerifyEmail(res.pendingEmail || normalizedEmail);
          setPendingVerifyMode('just_registered');
          setStep('master_verify_email');
          return;
        }

        setMasterGate({ ...masterGate, masterConfigured: true });
        await refreshUser();
        router.push('/master-admin');
        return;
      }

      // Login único del Admin Máster (Correo principal + Contraseña + Verificación obligatoria)
      const fb = await signInWithFirebaseEmail(normalizedEmail, masterPassword, keepSignedIn);
      if (fb.result && !fb.result.emailVerified) {
        setPendingVerifyEmail(fb.result.email);
        setPendingVerifyMode('unverified');
        setStep('master_verify_email');
        return;
      }

      await apiFetch<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'master-admin',
          email: normalizedEmail,
          password: masterPassword,
          masterPinToken: masterGate.masterPinToken,
          firebaseIdToken: fb.result?.idToken,
          keepSignedIn,
        }),
      });
      await refreshUser();
      router.push('/master-admin');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(
              'No se pudo validar el acceso de Admin Máster.',
              'Could not verify Master Admin access.'
            );
      if (
        msg.toLowerCase().includes('no verificado') ||
        msg.toLowerCase().includes('not verified')
      ) {
        setPendingVerifyEmail(masterEmail.trim().toLowerCase());
        setPendingVerifyMode('unverified');
        setStep('master_verify_email');
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTechAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!verifiedTech) return;
    setSubmitting(true);
    setError(null);
    try {
      const normalizedEmail = techEmail.trim().toLowerCase();
      if (techTab === 'login') {
        const fb = await signInWithFirebaseEmail(normalizedEmail, techPassword, keepSignedIn);
        if (fb.result && !fb.result.emailVerified) {
          setPendingVerifyEmail(fb.result.email);
          setPendingVerifyMode('unverified');
          setStep('tech_verify_email');
          return;
        }

        await apiFetch<{ user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'technician',
            email: normalizedEmail,
            password: techPassword,
            pinToken: verifiedTech.pinToken,
            firebaseIdToken: fb.result?.idToken,
            keepSignedIn,
          }),
        });
        await refreshUser();
        router.push('/admin');
      } else {
        // NO crea técnico en Firebase Auth ni en Firestore todavía; envía PIN de verificación de 6 dígitos
        const res = await apiFetch<{
          user?: UserProfile;
          pendingEmail?: string;
          requiresEmailVerification?: boolean;
        }>('/api/auth/register-tech', {
          method: 'POST',
          body: JSON.stringify({
            pinToken: verifiedTech.pinToken,
            name: techName,
            email: normalizedEmail,
            phone: techPhone || undefined,
            specialty: techSpecialty || undefined,
            password: techPassword,
            keepSignedIn,
            locale,
          }),
        });

        if (res.requiresEmailVerification) {
          setPendingVerifyEmail(res.pendingEmail || normalizedEmail);
          setPendingVerifyMode('just_registered');
          setStep('tech_verify_email');
          return;
        }

        await refreshUser();
        router.push('/admin');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(
              'No se pudo completar el acceso de técnico.',
              'Could not complete technician access.'
            );
      if (
        msg.toLowerCase().includes('no verificado') ||
        msg.toLowerCase().includes('not verified')
      ) {
        setPendingVerifyEmail(techEmail.trim().toLowerCase());
        setPendingVerifyMode('unverified');
        setStep('tech_verify_email');
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const portalHref =
    user?.role === 'MASTER_ADMIN'
      ? '/master-admin'
      : user?.role === 'TECHNICIAN' || user?.role === 'ADMIN'
        ? '/admin'
        : clientRedirectTarget;

  const portalLabel =
    user?.role === 'MASTER_ADMIN'
      ? t('Ir al Portal Admin Máster', 'Go to Master Admin Portal')
      : user?.role === 'TECHNICIAN' || user?.role === 'ADMIN'
        ? t('Ir al Portal Técnico', 'Go to Technician Portal')
        : t('Ir al Portal de Clientes', 'Go to Client Portal');

  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center justify-start py-1 md:min-h-[calc(100vh-8rem)] md:justify-center md:py-4">
      {user && step === 'choose_role' && (
        <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-snap-green-border bg-snap-green-soft px-4 py-3 md:mb-6 md:px-5 md:py-3.5">
          <div className="flex items-center gap-2.5 text-sm">
            <CheckCircle2 className="h-5 w-5 text-snap-green-dark" />
            <div>
              <p className="font-bold text-slate-950">
                {t('Sesión activa:', 'Signed in as:')} {user.name}
              </p>
              <p className="text-xs text-slate-600">
                {t('Rol:', 'Role:')}{' '}
                {user.role === 'MASTER_ADMIN'
                  ? t('Admin Máster', 'Master Admin')
                  : user.role === 'TECHNICIAN'
                    ? t('Técnico', 'Technician')
                    : t('Cliente', 'Client')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={portalHref}
              className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white"
            >
              {portalLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {t('Cambiar cuenta', 'Switch account')}
            </button>
          </div>
        </div>
      )}

      {/* ================= PASO 1: SELECCIÓN DE ROL ================= */}
      {step === 'choose_role' && (
        <>
          {/* Diseño compacto estilo App Nativa EXCLUSIVO para teléfono (< 768px) */}
          <div className="w-full rounded-3xl border border-slate-200 bg-white p-4 shadow-kickoff md:hidden">
            <div className="text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm">
                <Zap className="h-5 w-5 fill-slate-950" />
              </span>
              <h1 className="mt-2.5 text-xl font-black tracking-tight text-slate-950">
                {t('¿Cómo deseas ingresar?', 'How would you like to sign in?')}
              </h1>
            </div>

            {/* Acción principal compacta: Cotizar mi Equipo */}
            <Link
              href="/diagnose?quote=1"
              className="quote-hero-card mt-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-snap-green px-4 py-3.5 text-left shadow-sm transition active:scale-[0.98]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snap-green text-slate-950 shadow-sm">
                  <Camera className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-black tracking-tight text-slate-950">
                    {t('Cotizar mi Equipo', 'Get a Repair Quote')}
                  </h2>
                  <p className="text-[11px] font-bold text-snap-green-dark">
                    {t('Cotizar Ahora', 'Get a Quote')}
                  </p>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-snap-green text-slate-950 shadow-sm">
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>

            {/* Dos mosaicos compactos lado a lado (Cliente | Técnico) */}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('client_auth');
                }}
                className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left transition active:scale-[0.98]"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
                  <UserIcon className="h-5 w-5" />
                </span>
                <div className="mt-3">
                  <h2 className="text-base font-black leading-tight text-slate-950">
                    {t('Soy Cliente', 'Client')}
                  </h2>
                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-extrabold text-snap-green-dark">
                    {t('Entrar', 'Sign In')}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPin('');
                  setStep('tech_pin');
                }}
                className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-slate-950 p-3.5 text-left text-white transition active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-snap-green/20 text-snap-green">
                    <Wrench className="h-5 w-5" />
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-snap-green">
                    <KeyRound className="h-2.5 w-2.5" />
                    PIN
                  </span>
                </div>
                <div className="mt-3">
                  <h2 className="text-base font-black leading-tight text-white">
                    {t('Soy Técnico', 'Technician')}
                  </h2>
                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-extrabold text-snap-green">
                    {t('Ingresar PIN', 'Enter PIN')}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </button>
            </div>

            {/* Sello 90 días compacto desplegable */}
            <WarrantySeal90Days />
          </div>

          {/* Diseño completo de escritorio (>= 768px — 100% intacto en PC) */}
          <div className="hidden w-full rounded-[2rem] border border-slate-200 bg-white p-10 shadow-kickoff md:block">
            <div className="mx-auto max-w-xl text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm">
                <Zap className="h-6 w-6 fill-slate-950" />
              </span>
              <p className="mt-4 text-xs font-extrabold uppercase tracking-widest text-slate-950">
                {t('Bienvenido a', 'Welcome to')}{' '}
                <span className="normal-case tracking-tight">
                  Univers<span className="text-snap-green-dark">Solder</span>
                </span>
              </p>
              <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950">
                {t('¿Cómo deseas ingresar?', 'How would you like to sign in?')}
              </h1>
            </div>

            {/* Opción destacada: Cotizar Reparación directo sin crear cuenta previa */}
            <Link
              href="/diagnose?quote=1"
              className="quote-hero-card group mt-7 flex items-center justify-between gap-4 rounded-3xl border-2 border-snap-green p-7 text-left shadow-sm transition hover:border-snap-green-dark hover:shadow-kickoff-hover"
            >
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-snap-green text-slate-950 shadow-sm transition group-hover:bg-snap-green-dark group-hover:text-white">
                  <Camera className="h-6 w-6" />
                </span>
                <h2 className="text-2xl font-black tracking-tight text-slate-950">
                  {t('Cotizar mi Equipo', 'Get a Repair Quote')}
                </h2>
              </div>
              <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-snap-green px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition group-hover:bg-snap-green-dark group-hover:text-white">
                {t('Cotizar Ahora', 'Get a Quote')}
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </span>
            </Link>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {/* Tarjeta 1: Soy Cliente */}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('client_auth');
                }}
                className="group flex flex-col justify-between rounded-3xl border-2 border-slate-200 bg-white p-7 text-left transition hover:border-snap-green hover:bg-snap-green-soft/40 hover:shadow-kickoff-hover"
              >
                <div>
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark transition group-hover:bg-snap-green group-hover:text-slate-950">
                    <UserIcon className="h-6 w-6" />
                  </span>
                  <h2 className="mt-5 text-2xl font-black tracking-tight text-slate-950">
                    {t('Soy Cliente', 'I am a Client')}
                  </h2>
                </div>
                <div className="mt-6 inline-flex items-center gap-2 text-sm font-extrabold text-snap-green-dark">
                  {t('Entrar al Portal de Clientes', 'Enter Client Portal')}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </button>

              {/* Tarjeta 2: Soy Técnico / Admin Máster */}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPin('');
                  setStep('tech_pin');
                }}
                className="group flex flex-col justify-between rounded-3xl border-2 border-slate-200 bg-slate-950 p-7 text-left text-white transition hover:border-snap-green hover:shadow-kickoff-hover"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-snap-green/20 text-snap-green transition group-hover:bg-snap-green group-hover:text-slate-950">
                      <Wrench className="h-6 w-6" />
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-snap-green">
                      <KeyRound className="h-3 w-3" />
                      {t('PIN 6 Dígitos', '6-Digit PIN')}
                    </span>
                  </div>
                  <h2 className="mt-5 text-2xl font-black tracking-tight text-white">
                    {t('Soy Técnico', 'I am a Technician')}
                  </h2>
                </div>
                <div className="mt-6 inline-flex items-center gap-2 text-sm font-extrabold text-snap-green">
                  {t('Ingresar PIN de Técnico', 'Enter Technician PIN')}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </button>
            </div>

            {/* Sello oficial de 90 días de garantía */}
            <WarrantySeal90Days />
          </div>
        </>
      )}

      {/* ================= PASO 2A: CLIENTE ================= */}
      {step === 'client_auth' && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
          <button
            type="button"
            onClick={resetToRoleSelect}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('Volver a selección de rol', 'Back to role selection')}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
              <UserIcon className="h-3.5 w-3.5" />
              {t('Portal de Clientes', 'Client Portal')}
            </div>
            {isStandaloneApp && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-snap-green">
                <Smartphone className="h-3 w-3" />
                {t('App UniversSolder', 'UniversSolder App')}
              </span>
            )}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-950">
            {clientTab === 'login'
              ? t('Inicia sesión como Cliente', 'Sign in as Client')
              : t('Crea tu perfil de Cliente', 'Create your Client Profile')}
          </h1>

          {maintenanceOrderParam && (
            <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-amber-900">
                <BellRing className="h-4 w-4 shrink-0" />
                {t(
                  `Recordatorio de Mantenimiento · ${maintenanceOrderParam}`,
                  `Maintenance Reminder · ${maintenanceOrderParam}`
                )}
              </p>
              <p className="mt-1 text-slate-700">
                {t(
                  'Inicia sesión en tu cuenta de cliente para abrir tu orden y revisar tu recordatorio de mantenimiento recurrente.',
                  'Sign in to your client account to open your order and manage your recurring maintenance reminder.'
                )}
              </p>
              {isMobileDevice && !isStandaloneApp && (
                <a
                  href={`snapfix://client-access?maintenanceOrder=${encodeURIComponent(maintenanceOrderParam)}`}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-1.5 text-[11px] font-extrabold text-snap-green transition hover:opacity-90"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  {t('Continuar en la app instalada', 'Continue in installed app')}
                </a>
              )}
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setClientTab('login');
                setResetMode('none');
                setResetMessage(null);
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                clientTab === 'login'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Iniciar Sesión', 'Sign In')}
            </button>
            <button
              type="button"
              onClick={() => {
                setClientTab('register');
                setResetMode('none');
                setResetMessage(null);
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                clientTab === 'register'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Crear Cuenta', 'Create Account')}
            </button>
          </div>

          {resetMode === 'client' ? (
            <form onSubmit={handleSendPasswordReset} className="mt-5 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                {t(
                  'Ingresa tu correo registrado y te enviaremos un enlace seguro para restablecer tu contraseña.',
                  'Enter your registered email and we will send you a secure link to reset your password.'
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Correo electrónico', 'Email address')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder={t('tu@correo.com', 'you@email.com')}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              {resetMessage && (
                <div className="rounded-xl border border-snap-green-border bg-snap-green-soft px-3.5 py-2.5 text-xs font-semibold text-snap-green-deep">
                  {resetMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={resetSending}
                className="w-full rounded-2xl bg-snap-green py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                {resetSending
                  ? t('Enviando correo...', 'Sending email...')
                  : t('Enviar enlace de restablecimiento', 'Send password reset link')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode('none');
                  setError(null);
                  setResetMessage(null);
                }}
                className="w-full rounded-xl py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
              >
                {t('← Volver a iniciar sesión', '← Back to sign in')}
              </button>
            </form>
          ) : (
            <>
              <div className="mt-4">
                <FirebaseAuthProvidersBar
                  role="CLIENT"
                  intent={clientTab}
                  allowAnonymous={false}
                  prefillName={clientName}
                  prefillPhone={clientPhone}
                  redirectNextPath={clientRedirectTarget}
                  keepSignedIn={keepSignedIn}
                  disabled={submitting}
                  onAuthenticated={async (authedUser) => {
                    await finalizeClientAuth(authedUser);
                  }}
                  onError={setError}
                />
              </div>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-400">
                  {t('o con tu correo', 'or with email')}
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form onSubmit={handleClientSubmit} className="space-y-3.5">
                {clientTab === 'register' && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t('Nombre completo *', 'Full name *')}
                      </label>
                      <div className="relative">
                        <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder={t('Tu nombre completo', 'Your full name')}
                          className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t('Teléfono móvil (obligatorio) *', 'Mobile phone (required) *')}
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                        <input
                          type="tel"
                          required
                          autoComplete="tel"
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                          placeholder="+1 (402) 555-0194"
                          className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {t(
                          'Se verificará con un código SMS de 6 dígitos.',
                          'Verified with a 6-digit SMS code.'
                        )}
                      </p>
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Correo electrónico', 'Email address')}
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder={t('tu@correo.com', 'you@email.com')}
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">
                      {t('Contraseña', 'Password')}
                    </label>
                    {clientTab === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(clientEmail);
                          setResetMode('client');
                          setError(null);
                          setResetMessage(null);
                        }}
                        className="text-[11px] font-bold text-snap-green-dark hover:underline"
                      >
                        {t('¿Olvidaste tu contraseña?', 'Forgot password?')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type={showClientPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={clientPassword}
                      onChange={(e) => setClientPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowClientPassword((v) => !v)}
                      aria-label={
                        showClientPassword
                          ? t('Ocultar contraseña', 'Hide password')
                          : t('Mostrar contraseña', 'Show password')
                      }
                      className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showClientPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green">
                  <input
                    type="checkbox"
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                  />
                  <span>
                    {t(
                      'Mantener sesión abierta en este dispositivo',
                      'Keep me signed in on this device'
                    )}
                  </span>
                </label>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-2xl bg-snap-green py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                >
                  {submitting
                    ? t('Validando...', 'Verifying...')
                    : clientTab === 'login'
                      ? t('Entrar al Portal de Clientes', 'Enter Client Portal')
                      : t('Crear Cuenta y Recibir PIN', 'Create Account & Get PIN')}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* ================= PASO 2A-VERIFICACIÓN: CONFIRMAR CORREO POR PIN ================= */}
      {step === 'client_verify_email' && (
        <EmailVerificationGate
          email={pendingVerifyEmail || clientEmail}
          mode={pendingVerifyMode}
          role="CLIENT"
          keepSignedIn={keepSignedIn}
          onVerified={async (verifiedUser) => {
            await finalizeClientAuth(verifiedUser);
          }}
          onBack={() => {
            setStep('client_auth');
            setClientTab('login');
            setError(null);
          }}
        />
      )}

      {/* ================= PASO 2A-TELÉFONO: VERIFICACIÓN OBLIGATORIA POR SMS ================= */}
      {step === 'client_verify_phone' && (
        <PhoneVerificationGate
          initialPhone={pendingPhoneInitial || clientPhone || user?.phone || ''}
          keepSignedIn={keepSignedIn}
          onVerified={async () => {
            await refreshUser();
            router.push(clientRedirectTarget);
          }}
          onBack={async () => {
            await logout();
            setStep('client_auth');
            setError(null);
          }}
        />
      )}

      {/* ================= PASO 2B: PIN 6 DÍGITOS ================= */}
      {step === 'tech_pin' && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
          <button
            type="button"
            onClick={resetToRoleSelect}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('Volver a selección de rol', 'Back to role selection')}
          </button>

          <div className="text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
              <KeyRound className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-950">
              {t('PIN de Acceso Técnico', 'Technician Access PIN')}
            </h1>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPin(pin);
            }}
            className="mt-6 space-y-5"
          >
            <div className="relative">
              <input
                ref={pinInputRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={pin}
                onChange={(e) => handlePinChange(e.target.value)}
                aria-label={t('PIN de 6 dígitos', '6-digit PIN')}
                className="sr-only"
              />
              <div
                onClick={() => pinInputRef.current?.focus()}
                className="grid cursor-text grid-cols-6 gap-2"
              >
                {Array.from({ length: 6 }).map((_, idx) => {
                  const char = pin[idx] || '';
                  const isActive = idx === pin.length && !submitting;
                  return (
                    <div
                      key={idx}
                      className={`flex h-14 items-center justify-center rounded-2xl border-2 font-mono text-2xl font-black transition ${
                        char
                          ? 'border-snap-green bg-snap-green-soft text-slate-950'
                          : isActive
                            ? 'border-slate-950 bg-white text-slate-950'
                            : 'border-slate-200 bg-slate-50 text-slate-400'
                      }`}
                    >
                      {char ? (showPinDigits ? char : '•') : ''}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPinDigits((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-900"
                >
                  {showPinDigits ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> {t('Ocultar dígitos', 'Hide digits')}
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> {t('Mostrar dígitos', 'Show digits')}
                    </>
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-center text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleKeypadDigit(digit)}
                  className="h-12 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-lg font-extrabold text-slate-950 transition hover:border-snap-green hover:bg-snap-green-soft active:scale-95 disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPin('');
                  setError(null);
                }}
                className="h-12 rounded-2xl border border-slate-200 bg-white text-xs font-bold text-slate-500 transition hover:bg-slate-100"
              >
                {t('Limpiar', 'Clear')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleKeypadDigit('0')}
                className="h-12 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-lg font-extrabold text-slate-950 transition hover:border-snap-green hover:bg-snap-green-soft active:scale-95 disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleKeypadBackspace}
                aria-label={t('Borrar dígito', 'Delete digit')}
                className="flex h-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting || pin.length !== 6}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting
                ? t('Verificando PIN...', 'Verifying PIN...')
                : t('Validar PIN de 6 Dígitos', 'Verify 6-Digit PIN')}
            </button>
          </form>
        </div>
      )}

      {/* ================= PASO 2D: LOGIN ÚNICO DEL ADMIN MÁSTER ================= */}
      {step === 'master_auth' && masterGate && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
          <button
            type="button"
            onClick={() => {
              setStep('tech_pin');
              setPin('');
              setResetMode('none');
              setResetMessage(null);
              setError(null);
            }}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('Volver al PIN', 'Back to PIN')}
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-950 px-3 py-1 text-xs font-bold text-snap-green">
            <Crown className="h-3.5 w-3.5" />
            {t('PIN Maestro Validado', 'Master PIN Verified')}
          </div>

          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-950">
            {masterGate.masterConfigured
              ? t('Login de Admin Máster', 'Master Admin Sign In')
              : t('Configurar Admin Máster', 'Set Up Master Admin')}
          </h1>

          {resetMode === 'master' ? (
            <form onSubmit={handleSendPasswordReset} className="mt-5 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                {t(
                  'Te enviaremos un enlace seguro para restablecer la contraseña a tu correo principal de Admin Máster.',
                  'We will send a secure password reset link to your Master Admin primary email.'
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Correo principal de Admin Máster', 'Master Admin Primary Email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              {resetMessage && (
                <div className="rounded-xl border border-snap-green-border bg-snap-green-soft px-3.5 py-2.5 text-xs font-semibold text-snap-green-deep">
                  {resetMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={resetSending}
                className="w-full rounded-2xl bg-snap-green py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                {resetSending
                  ? t('Enviando correo...', 'Sending email...')
                  : t('Enviar enlace de restablecimiento', 'Send password reset link')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode('none');
                  setError(null);
                  setResetMessage(null);
                }}
                className="w-full rounded-xl py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
              >
                {t('← Volver al login de Admin Máster', '← Back to Master Admin sign in')}
              </button>
            </form>
          ) : (
            <div className="mt-5">
              <FirebaseAuthProvidersBar
                role="MASTER_ADMIN"
                intent={masterGate.masterConfigured ? 'login' : 'register'}
                masterPinToken={masterGate.masterPinToken}
                allowAnonymous={false}
                prefillName={masterNameInput}
                redirectNextPath="/master-admin"
                keepSignedIn={keepSignedIn}
                disabled={submitting}
                onAuthenticated={async () => {
                  await refreshUser();
                  router.push('/master-admin');
                }}
                onError={setError}
              />

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-400">
                  {t('o con tu correo principal', 'or with primary email')}
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form onSubmit={handleMasterAuthSubmit} className="space-y-3.5">
              {!masterGate.masterConfigured && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Nombre del Admin Máster *', 'Master Admin Name *')}
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={masterNameInput}
                      onChange={(e) => setMasterNameInput(e.target.value)}
                      placeholder={t('Admin Máster', 'Master Admin')}
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Correo Principal *', 'Primary Email *')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={masterEmail}
                    onChange={(e) => setMasterEmail(e.target.value)}
                    placeholder={t('tu-correo@dominio.com', 'your-email@domain.com')}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    {t('Contraseña *', 'Password *')}
                  </label>
                  {masterGate.masterConfigured && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(masterEmail);
                        setResetMode('master');
                        setError(null);
                        setResetMessage(null);
                      }}
                      className="text-[11px] font-bold text-snap-green-dark hover:underline"
                    >
                      {t('¿Olvidaste tu contraseña?', 'Forgot password?')}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type={showMasterPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={masterPassword}
                    onChange={(e) => setMasterPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPassword((v) => !v)}
                    aria-label={
                      showMasterPassword
                        ? t('Ocultar contraseña', 'Hide password')
                        : t('Mostrar contraseña', 'Show password')
                    }
                    className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showMasterPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {!masterGate.masterConfigured && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Confirmar contraseña *', 'Confirm password *')}
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type={showMasterConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={masterConfirmPassword}
                      onChange={(e) => setMasterConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMasterConfirmPassword((v) => !v)}
                      aria-label={
                        showMasterConfirmPassword
                          ? t('Ocultar contraseña', 'Hide password')
                          : t('Mostrar contraseña', 'Show password')
                      }
                      className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showMasterConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green">
                <input
                  type="checkbox"
                  checked={keepSignedIn}
                  onChange={(e) => setKeepSignedIn(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
                <span>
                  {t(
                    'Mantener sesión abierta en este dispositivo',
                    'Keep me signed in on this device'
                  )}
                </span>
              </label>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting
                  ? t('Validando...', 'Verifying...')
                  : masterGate.masterConfigured
                    ? t('Entrar al Portal Admin Máster', 'Enter Master Admin Portal')
                    : t('Guardar y Enviar PIN de Verificación', 'Save & Send Verification PIN')}
              </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ================= PASO 2E: VERIFICACIÓN OBLIGATORIA DE CORREO ADMIN MÁSTER ================= */}
      {step === 'master_verify_email' && masterGate && (
        <EmailVerificationGate
          email={pendingVerifyEmail || masterEmail}
          mode={pendingVerifyMode}
          role="MASTER_ADMIN"
          masterPinToken={masterGate.masterPinToken}
          keepSignedIn={keepSignedIn}
          portalLabelEs="Portal Admin Máster"
          portalLabelEn="Master Admin Portal"
          onVerified={async () => {
            await refreshUser();
            router.push('/master-admin');
          }}
          onBack={() => {
            setStep('master_auth');
            setError(null);
          }}
        />
      )}

      {/* ================= PASO 2C: ACCESO DE TÉCNICO (INICIAR SESIÓN O CREAR CUENTA) ================= */}
      {step === 'tech_login' && verifiedTech && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-kickoff sm:p-8">
          <button
            type="button"
            onClick={() => {
              setStep('tech_pin');
              setPin('');
              setResetMode('none');
              setResetMessage(null);
              setError(null);
            }}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('Ingresar otro PIN', 'Enter another PIN')}
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {verifiedTech.technician
              ? `${t('PIN Verificado', 'PIN Verified')} · ${verifiedTech.technician.name}`
              : t('PIN de Técnico Verificado', 'Technician PIN Verified')}
          </div>

          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-950">
            {techTab === 'login'
              ? t('Inicio de Sesión de Técnico', 'Technician Sign In')
              : t('Crear Cuenta de Técnico', 'Create Technician Account')}
          </h1>

          {/* Pestañas Iniciar Sesión / Crear Cuenta para Técnicos */}
          <div className="mt-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTechTab('login');
                setResetMode('none');
                setResetMessage(null);
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                techTab === 'login'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Iniciar Sesión', 'Sign In')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTechTab('register');
                setResetMode('none');
                setResetMessage(null);
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                techTab === 'register'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Crear Cuenta', 'Create Account')}
            </button>
          </div>

          {resetMode === 'tech' ? (
            <form onSubmit={handleSendPasswordReset} className="mt-5 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                {t(
                  'Te enviaremos un correo de restablecimiento de contraseña a tu cuenta de técnico.',
                  'We will send a password reset email to your technician account.'
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Correo de Técnico', 'Technician Email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              {resetMessage && (
                <div className="rounded-xl border border-snap-green-border bg-snap-green-soft px-3.5 py-2.5 text-xs font-semibold text-snap-green-deep">
                  {resetMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={resetSending}
                className="w-full rounded-2xl bg-snap-green py-3 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                {resetSending
                  ? t('Enviando correo...', 'Sending email...')
                  : t('Enviar correo de restablecimiento', 'Send password reset email')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode('none');
                  setError(null);
                  setResetMessage(null);
                }}
                className="w-full rounded-xl py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
              >
                {t('← Volver al inicio de sesión de técnico', '← Back to technician sign in')}
              </button>
            </form>
          ) : (
            <div className="mt-5">
              <FirebaseAuthProvidersBar
                role="TECHNICIAN"
                intent={techTab}
                pinToken={verifiedTech.pinToken}
                prefillName={techName || verifiedTech.technician?.name || ''}
                prefillPhone={techPhone || verifiedTech.technician?.phone || ''}
                prefillSpecialty={techSpecialty || verifiedTech.technician?.specialty || ''}
                redirectNextPath="/admin"
                keepSignedIn={keepSignedIn}
                disabled={submitting}
                onAuthenticated={async () => {
                  await refreshUser();
                  router.push('/admin');
                }}
                onError={setError}
              />

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-400">
                  {t('o con correo y contraseña', 'or with email & password')}
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form onSubmit={handleTechAuthSubmit} className="space-y-3.5">
              {techTab === 'register' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {t('Nombre completo *', 'Full name *')}
                    </label>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={techName}
                        onChange={(e) => setTechName(e.target.value)}
                        placeholder={t('Nombre del técnico', 'Technician name')}
                        className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t('Teléfono (opc.)', 'Phone (opt.)')}
                      </label>
                      <input
                        type="tel"
                        value={techPhone}
                        onChange={(e) => setTechPhone(e.target.value)}
                        placeholder="(402) 555-0188"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-snap-green"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t('Especialidad', 'Specialty')}
                      </label>
                      <input
                        type="text"
                        value={techSpecialty}
                        onChange={(e) => setTechSpecialty(e.target.value)}
                        placeholder={t('Consolas / Laptops', 'Consoles / Laptops')}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-snap-green"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Correo de Técnico', 'Technician Email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={techEmail}
                    onChange={(e) => setTechEmail(e.target.value)}
                    placeholder={t('correo@taller.com', 'tech@workshop.com')}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    {t('Contraseña de Técnico', 'Technician Password')}
                  </label>
                  {techTab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(techEmail);
                        setResetMode('tech');
                        setError(null);
                        setResetMessage(null);
                      }}
                      className="text-[11px] font-bold text-snap-green-dark hover:underline"
                    >
                      {t('¿Olvidaste tu contraseña?', 'Forgot password?')}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type={showTechPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={techPassword}
                    onChange={(e) => setTechPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTechPassword((v) => !v)}
                    aria-label={
                      showTechPassword
                        ? t('Ocultar contraseña', 'Hide password')
                        : t('Mostrar contraseña', 'Show password')
                    }
                    className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showTechPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-snap-green">
                <input
                  type="checkbox"
                  checked={keepSignedIn}
                  onChange={(e) => setKeepSignedIn(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
                <span>
                  {t(
                    'Mantener sesión abierta en este dispositivo',
                    'Keep me signed in on this device'
                  )}
                </span>
              </label>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <Wrench className="h-4 w-4" />
                {submitting
                  ? t('Procesando...', 'Processing...')
                  : techTab === 'login'
                    ? t('Entrar al Portal de Técnico', 'Enter Technician Portal')
                    : t('Crear Cuenta y Recibir PIN', 'Create Account & Get PIN')}
              </button>
              </form>
            </div>
          )}
        </div>
      )}
      {/* ================= PASO 2F: VERIFICACIÓN OBLIGATORIA DE CORREO DE TÉCNICO ================= */}
      {step === 'tech_verify_email' && verifiedTech && (
        <EmailVerificationGate
          email={pendingVerifyEmail || techEmail}
          mode={pendingVerifyMode}
          role="TECHNICIAN"
          techPinToken={verifiedTech.pinToken}
          keepSignedIn={keepSignedIn}
          portalLabelEs="Portal Técnico"
          portalLabelEn="Technician Portal"
          onVerified={async () => {
            await refreshUser();
            router.push('/admin');
          }}
          onBack={() => {
            setStep('tech_login');
            setTechTab('login');
            setError(null);
          }}
        />
      )}
    </div>
  );
}

function WelcomeAuthFallback() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-md items-center justify-center py-4">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 shadow-kickoff">
        {t('Cargando UniversSolder...', 'Loading UniversSolder...')}
      </div>
    </div>
  );
}

export default function WelcomeAuthPage() {
  return (
    <Suspense fallback={<WelcomeAuthFallback />}>
      <WelcomeAuthContent />
    </Suspense>
  );
}

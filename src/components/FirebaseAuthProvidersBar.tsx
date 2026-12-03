'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Phone, UserRoundCheck, CheckCircle2, X, Loader2, ShieldCheck } from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import { apiFetch } from '@/lib/api-client';
import {
  clearPhoneRecaptcha,
  confirmFirebasePhoneCode,
  isFirebaseClientConfigured,
  sendFirebasePhoneCode,
  signInFirebaseAnonymously,
  signInWithGoogle,
} from '@/lib/firebase-client';
import { useLanguage } from './LanguageProvider';
import type { UserProfile } from '@/types/snapfix';

interface FirebaseAuthProvidersBarProps {
  role: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  intent?: 'login' | 'register';
  pinToken?: string;
  masterPinToken?: string;
  allowAnonymous?: boolean;
  prefillName?: string;
  prefillPhone?: string;
  prefillSpecialty?: string;
  redirectNextPath?: string;
  keepSignedIn?: boolean;
  disabled?: boolean;
  onAuthenticated: (user: UserProfile) => void | Promise<void>;
  onError?: (message: string | null) => void;
}

export default function FirebaseAuthProvidersBar({
  role,
  intent = 'login',
  pinToken,
  masterPinToken,
  allowAnonymous = role !== 'MASTER_ADMIN',
  prefillName = '',
  prefillPhone = '',
  prefillSpecialty = '',
  redirectNextPath,
  keepSignedIn = true,
  disabled = false,
  onAuthenticated,
  onError,
}: FirebaseAuthProvidersBarProps) {
  const { t } = useLanguage();
  const [busyProvider, setBusyProvider] = useState<'google' | 'phone' | 'anonymous' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Flujo de acceso por Teléfono (SMS)
  const [phonePanelOpen, setPhonePanelOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState(prefillPhone);
  const [phoneNameInput, setPhoneNameInput] = useState(prefillName);
  const [smsCode, setSmsCode] = useState('');
  const [formattedPhone, setFormattedPhone] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (prefillPhone && !phoneInput) setPhoneInput(prefillPhone);
  }, [prefillPhone, phoneInput]);

  useEffect(() => {
    if (prefillName && !phoneNameInput) setPhoneNameInput(prefillName);
  }, [prefillName, phoneNameInput]);

  useEffect(() => {
    return () => {
      clearPhoneRecaptcha();
    };
  }, []);

  const isBusy = disabled || busyProvider !== null;

  function reportError(msg: string | null) {
    setLocalError(msg);
    if (msg === null) {
      onError?.(null);
    }
  }

  async function handleGoogleClick() {
    reportError(null);
    setBusyProvider('google');
    try {
      if (!isFirebaseClientConfigured) {
        throw new Error(
          t(
            'El acceso con Google no está disponible en este momento.',
            'Google sign-in is currently unavailable.'
          )
        );
      }
      const res = await signInWithGoogle({
        role,
        pinToken,
        masterPinToken,
        name: prefillName || undefined,
        phone: prefillPhone || undefined,
        specialty: prefillSpecialty || undefined,
        nextPath: redirectNextPath,
        keepSignedIn,
      });

      if (res.redirected || !res.result) {
        return;
      }

      const googleUser = res.result;
      const loginRes = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'google',
          role,
          email: googleUser.email,
          name: prefillName.trim() || googleUser.name,
          phone: prefillPhone.trim() || undefined,
          specialty: prefillSpecialty.trim() || undefined,
          avatarUrl: googleUser.avatarUrl,
          pinToken,
          masterPinToken,
          firebaseIdToken: googleUser.idToken,
          keepSignedIn,
        }),
      });
      await onAuthenticated(loginRes.user);
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : t('No se pudo conectar con Google.', 'Could not sign in with Google.')
      );
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleSendSmsCode(e: React.FormEvent) {
    e.preventDefault();
    reportError(null);
    if (!recaptchaContainerRef.current) return;
    setBusyProvider('phone');
    try {
      const sent = await sendFirebasePhoneCode(
        phoneInput,
        recaptchaContainerRef.current,
        keepSignedIn
      );
      setConfirmationResult(sent.confirmation);
      setFormattedPhone(sent.formattedPhone);
      setSmsCode('');
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : t('No se pudo enviar el código SMS.', 'Could not send SMS code.')
      );
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleVerifySmsCode(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmationResult) return;
    reportError(null);
    setBusyProvider('phone');
    try {
      const verifiedPhoneUser = await confirmFirebasePhoneCode(confirmationResult, smsCode);
      const loginRes = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'phone',
          role,
          name: phoneNameInput.trim() || prefillName.trim() || undefined,
          specialty: prefillSpecialty.trim() || undefined,
          pinToken,
          masterPinToken,
          firebaseIdToken: verifiedPhoneUser.idToken,
          keepSignedIn,
        }),
      });
      setPhonePanelOpen(false);
      setConfirmationResult(null);
      setSmsCode('');
      await onAuthenticated(loginRes.user);
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : t('No se pudo verificar el código SMS.', 'Could not verify SMS code.')
      );
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleAnonymousClick() {
    if (role === 'MASTER_ADMIN') return;
    reportError(null);
    setBusyProvider('anonymous');
    try {
      const anonUser = await signInFirebaseAnonymously(keepSignedIn);
      const loginRes = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'anonymous',
          role,
          name: prefillName.trim() || undefined,
          pinToken,
          firebaseIdToken: anonUser.idToken,
          keepSignedIn,
        }),
      });
      await onAuthenticated(loginRes.user);
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : t('No se pudo completar el acceso anónimo.', 'Could not complete anonymous sign-in.')
      );
    } finally {
      setBusyProvider(null);
    }
  }

  return (
    <div className="space-y-2.5">
      {/* 1. Botón principal de Google */}
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleGoogleClick()}
        className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
      >
        {busyProvider === 'google' ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-600" />
        ) : (
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
        )}
        {busyProvider === 'google'
          ? t('Conectando con Google...', 'Connecting with Google...')
          : intent === 'register'
            ? t('Registrarme con Google', 'Sign up with Google')
            : t('Continuar con Google', 'Continue with Google')}
      </button>

      {/* 2. Botones de Teléfono (SMS) y Acceso Anónimo */}
      <div className={`grid gap-2 ${allowAnonymous ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            reportError(null);
            setPhonePanelOpen((prev) => {
              if (prev) {
                clearPhoneRecaptcha();
                setConfirmationResult(null);
                setSmsCode('');
              }
              return !prev;
            });
          }}
          className={`flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-bold transition disabled:opacity-60 ${
            phonePanelOpen
              ? 'border-snap-green bg-snap-green-soft text-snap-green-deep'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
          }`}
        >
          <Phone className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
          {t('Teléfono (SMS)', 'Phone (SMS)')}
        </button>

        {allowAnonymous && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAnonymousClick()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
          >
            {busyProvider === 'anonymous' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
            ) : (
              <UserRoundCheck className="h-3.5 w-3.5 shrink-0 text-slate-600" />
            )}
            {busyProvider === 'anonymous'
              ? t('Ingresando...', 'Entering...')
              : t('Anónimo', 'Anonymous')}
          </button>
        )}
      </div>

      {/* 3. Panel inline para verificación por Teléfono (SMS) */}
      {phonePanelOpen && (
        <div className="rounded-2xl border border-snap-green-border bg-snap-green-soft/40 p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <Phone className="h-3.5 w-3.5 text-snap-green-dark" />
              {confirmationResult
                ? t('Ingresa el código SMS', 'Enter SMS code')
                : t('Acceso con Teléfono (SMS)', 'Phone Sign-In (SMS)')}
            </div>
            <button
              type="button"
              onClick={() => {
                clearPhoneRecaptcha();
                setPhonePanelOpen(false);
                setConfirmationResult(null);
                setSmsCode('');
                reportError(null);
              }}
              aria-label={t('Cerrar', 'Close')}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {!confirmationResult ? (
            <form onSubmit={(e) => void handleSendSmsCode(e)} className="space-y-2.5">
              {intent === 'register' && (
                <input
                  type="text"
                  value={phoneNameInput}
                  onChange={(e) => setPhoneNameInput(e.target.value)}
                  placeholder={t('Tu nombre completo (opcional)', 'Full name (optional)')}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                />
              )}
              <div>
                <input
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+1 (402) 555-0194"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  {t(
                    '10 dígitos para EE.UU. (+1 automático) o escribe +código de país (ej. +52...).',
                    '10 digits for US (+1 automatic) or include +country code (e.g. +52...).'
                  )}
                </p>
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-950 py-2.5 text-xs font-extrabold text-white transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-60"
              >
                {busyProvider === 'phone' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {t('Enviando SMS...', 'Sending SMS...')}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('Enviar código SMS', 'Send SMS code')}
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifySmsCode(e)} className="space-y-2.5">
              <div className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-snap-green-dark" />
                {t(`Código enviado a ${formattedPhone}`, `Code sent to ${formattedPhone}`)}
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={smsCode}
                onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-center font-mono text-base font-black tracking-[0.35em] text-slate-950 outline-none focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isBusy || smsCode.length < 6}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-snap-green py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                >
                  {busyProvider === 'phone' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {busyProvider === 'phone'
                    ? t('Verificando...', 'Verifying...')
                    : t('Verificar y entrar', 'Verify & sign in')}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    clearPhoneRecaptcha();
                    setConfirmationResult(null);
                    setSmsCode('');
                    reportError(null);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  {t('Cambiar', 'Change')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Contenedor invisible para reCAPTCHA de Teléfono */}
      <div ref={recaptchaContainerRef} />

      {/* Error inmediato junto a los botones de Google / Teléfono / Anónimo */}
      {localError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {localError}
        </div>
      )}
    </div>
  );
}

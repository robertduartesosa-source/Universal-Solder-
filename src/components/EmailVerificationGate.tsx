'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  CheckCircle2,
  Send,
  ArrowLeft,
  ShieldAlert,
  Mail,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { signOutFirebase } from '@/lib/firebase-client';
import { useLanguage } from './LanguageProvider';
import type { UserProfile } from '@/types/snapfix';

interface EmailVerificationGateProps {
  email: string;
  mode: 'just_registered' | 'unverified';
  role?: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  masterPinToken?: string;
  techPinToken?: string;
  portalLabelEs?: string;
  portalLabelEn?: string;
  keepSignedIn?: boolean;
  onVerified: (user?: UserProfile) => void;
  onBack?: () => void;
}

export default function EmailVerificationGate({
  email,
  mode,
  role = 'CLIENT',
  portalLabelEs = 'Portal de Clientes',
  portalLabelEn = 'Client Portal',
  keepSignedIn,
  onVerified,
  onBack,
}: EmailVerificationGateProps) {
  const { locale, t } = useLanguage();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState<number>(mode === 'just_registered' ? 25 : 0);
  const autoRequestedRef = useRef(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [cooldown]);

  // Si llegó por una cuenta existente aún no verificada, envía automáticamente un PIN de 6 dígitos
  useEffect(() => {
    if (mode !== 'unverified' || autoRequestedRef.current || !email) return;
    autoRequestedRef.current = true;
    void (async () => {
      setResending(true);
      try {
        await apiFetch('/api/auth/resend-verification', {
          method: 'POST',
          body: JSON.stringify({ locale, email, role }),
        });
        setCooldown(30);
        setFeedback({
          type: 'success',
          text: t(
            `Enviamos un PIN de verificación de 6 dígitos a ${email}. Ingrésalo para activar tu acceso.`,
            `We sent a 6-digit verification PIN to ${email}. Enter it to activate your access.`
          ),
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : t(
                  'No se pudo enviar el PIN de verificación.',
                  'Could not send the verification PIN.'
                ),
        });
      } finally {
        setResending(false);
      }
    })();
  }, [email, locale, mode, role, t]);

  async function submitPinCode(rawCode: string) {
    const cleaned = rawCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6 || verifying) return;

    setVerifying(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile; redirectTo?: string }>(
        '/api/auth/complete-email-verification',
        {
          method: 'POST',
          body: JSON.stringify({
            pin: cleaned,
            ...(keepSignedIn !== undefined ? { keepSignedIn } : {}),
          }),
        }
      );
      await signOutFirebase();
      onVerified(res.user);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'PIN de verificación incorrecto o expirado.',
                'Incorrect or expired verification PIN.'
              ),
      });
      setDigits(['', '', '', '', '', '']);
      window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 60);
    } finally {
      setVerifying(false);
    }
  }

  function handleDigitChange(index: number, rawValue: string) {
    const numeric = rawValue.replace(/\D/g, '');
    if (!numeric) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Soporte completo para pegar los 6 dígitos completos desde el correo
    if (numeric.length > 1) {
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < 6 && i < numeric.length; i += 1) {
        next[i] = numeric[i];
      }
      setDigits(next);
      setFeedback(null);
      const focusIdx = Math.min(numeric.length, 5);
      inputRefs.current[focusIdx]?.focus();
      if (numeric.length >= 6) {
        void submitPinCode(numeric.slice(0, 6));
      }
      return;
    }

    const next = [...digits];
    next[index] = numeric[0];
    setDigits(next);
    setFeedback(null);

    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    } else {
      const joined = next.join('');
      if (joined.length === 6) {
        void submitPinCode(joined);
      }
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setFeedback(null);
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
    if (pasted.length === 6) {
      void submitPinCode(pasted);
    }
  }

  async function handleResendPin() {
    if (resending || cooldown > 0) return;
    setResending(true);
    setFeedback(null);
    try {
      await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ locale, email, role }),
      });
      setDigits(['', '', '', '', '', '']);
      setCooldown(30);
      setFeedback({
        type: 'success',
        text: t(
          `Enviamos un nuevo PIN de 6 dígitos a ${email}. Revisa tu bandeja de entrada o spam.`,
          `We sent a new 6-digit PIN to ${email}. Check your inbox or spam folder.`
        ),
      });
      window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 60);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo reenviar el PIN de verificación.',
                'Could not resend the verification PIN.'
              ),
      });
    } finally {
      setResending(false);
    }
  }

  async function handleBackClick() {
    await signOutFirebase();
    onBack?.();
  }

  const fullPin = digits.join('');
  const isUnverifiedWarning = mode === 'unverified';

  return (
    <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-kickoff sm:p-8">
      <span
        className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
          isUnverifiedWarning
            ? 'bg-amber-50 text-amber-800'
            : 'bg-slate-950 text-snap-green'
        }`}
      >
        {isUnverifiedWarning ? (
          <ShieldAlert className="h-7 w-7" />
        ) : (
          <KeyRound className="h-7 w-7" />
        )}
      </span>

      <h2 className="mt-4 text-2xl font-black tracking-tight text-slate-950">
        {t('Ingresa tu PIN de Verificación', 'Enter Your Verification PIN')}
      </h2>

      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {t(
          `Enviamos un PIN único de 6 dígitos a tu correo electrónico. Ingrésalo para crear tu cuenta y obtener acceso al ${portalLabelEs}.`,
          `We sent a 6-digit PIN to your email address. Enter it below to create your account and unlock access to the ${portalLabelEn}.`
        )}
      </p>

      <div className="mt-4 inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 font-mono text-xs font-bold text-slate-900">
        <Mail className="h-3.5 w-3.5 text-snap-green-dark" />
        {email}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPinCode(fullPin);
        }}
        className="mt-6 space-y-5"
      >
        <div>
          <label className="mb-2 block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            {t('PIN de 6 dígitos del correo', '6-digit email PIN')}
          </label>
          <div className="grid grid-cols-6 gap-2">
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                disabled={verifying}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={handlePaste}
                aria-label={`${t('Dígito', 'Digit')} ${idx + 1}`}
                className="h-14 w-full rounded-2xl border-2 border-slate-200 bg-white text-center font-mono text-2xl font-black text-slate-950 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/25 disabled:opacity-60"
              />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {t(
              'El PIN expira en 15 minutos. También puedes pegarlo completo.',
              'The PIN expires in 15 minutes. You can also paste all 6 digits at once.'
            )}
          </p>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold ${
              feedback.type === 'success'
                ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="submit"
            disabled={verifying || fullPin.length !== 6}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {verifying
              ? t('Verificando PIN...', 'Verifying PIN...')
              : t('Verificar PIN y Activar Cuenta', 'Verify PIN & Activate Account')}
          </button>

          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={() => void handleResendPin()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-bold text-slate-800 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {resending
              ? t('Enviando nuevo PIN...', 'Sending new PIN...')
              : cooldown > 0
                ? t(
                    `Reenviar PIN en ${cooldown}s`,
                    `Resend PIN in ${cooldown}s`
                  )
                : t('Reenviar PIN de 6 dígitos', 'Resend 6-digit PIN')}
          </button>

          {onBack && (
            <button
              type="button"
              onClick={() => void handleBackClick()}
              className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t('Volver / Usar otra cuenta', 'Back / Use another account')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

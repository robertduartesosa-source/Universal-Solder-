'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Phone,
  CheckCircle2,
  Send,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  Edit3,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import { apiFetch } from '@/lib/api-client';
import {
  clearPhoneRecaptcha,
  confirmFirebasePhoneCode,
  sendFirebasePhoneCode,
} from '@/lib/firebase-client';
import { useLanguage } from './LanguageProvider';
import type { UserProfile } from '@/types/snapfix';

interface PhoneVerificationGateProps {
  initialPhone?: string;
  keepSignedIn?: boolean;
  titleEs?: string;
  titleEn?: string;
  subtitleEs?: string;
  subtitleEn?: string;
  onVerified: (user: UserProfile) => void | Promise<void>;
  onBack?: () => void;
  backLabelEs?: string;
  backLabelEn?: string;
}

export default function PhoneVerificationGate({
  initialPhone = '',
  keepSignedIn = true,
  titleEs = 'Verifica tu Teléfono',
  titleEn = 'Verify Your Phone Number',
  subtitleEs = 'Para proteger tus órdenes y cotizaciones, verifica tu número móvil con un código SMS de 6 dígitos.',
  subtitleEn = 'To protect your repair orders and quotes, verify your mobile number with a 6-digit SMS code.',
  onVerified,
  onBack,
  backLabelEs = 'Cerrar sesión / Volver',
  backLabelEn = 'Sign out / Back',
}: PhoneVerificationGateProps) {
  const { t } = useLanguage();
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [formattedPhone, setFormattedPhone] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (initialPhone && !phoneInput) {
      setPhoneInput(initialPhone);
    }
  }, [initialPhone, phoneInput]);

  useEffect(() => {
    return () => {
      clearPhoneRecaptcha();
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [cooldown]);

  async function sendSmsCode(targetPhone: string) {
    if (!recaptchaContainerRef.current || sending) return;
    setSending(true);
    setFeedback(null);
    try {
      const sent = await sendFirebasePhoneCode(
        targetPhone,
        recaptchaContainerRef.current,
        keepSignedIn
      );
      setConfirmationResult(sent.confirmation);
      setFormattedPhone(sent.formattedPhone);
      setDigits(['', '', '', '', '', '']);
      setCooldown(35);
      setFeedback({
        type: 'success',
        text: t(
          `Enviamos un código SMS de 6 dígitos al ${sent.formattedPhone}.`,
          `We sent a 6-digit SMS code to ${sent.formattedPhone}.`
        ),
      });
      window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 80);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo enviar el código SMS. Revisa tu número e intenta nuevamente.',
                'Could not send the SMS code. Check your number and try again.'
              ),
      });
    } finally {
      setSending(false);
    }
  }

  async function handleSendSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendSmsCode(phoneInput);
  }

  async function submitSmsCode(rawCode: string) {
    const cleaned = rawCode.replace(/\D/g, '').slice(0, 6);
    if (!confirmationResult || cleaned.length !== 6 || verifying) return;
    setVerifying(true);
    setFeedback(null);
    try {
      const verifiedPhoneFb = await confirmFirebasePhoneCode(confirmationResult, cleaned);
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/verify-phone', {
        method: 'POST',
        body: JSON.stringify({
          firebaseIdToken: verifiedPhoneFb.idToken,
          keepSignedIn,
        }),
      });
      await onVerified(res.user);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'Código SMS incorrecto o expirado. Intenta nuevamente.',
                'Incorrect or expired SMS code. Please try again.'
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

    if (numeric.length > 1) {
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < 6 && i < numeric.length; i += 1) {
        next[i] = numeric[i];
      }
      setDigits(next);
      setFeedback(null);
      inputRefs.current[Math.min(numeric.length, 5)]?.focus();
      if (numeric.length >= 6) {
        void submitSmsCode(numeric.slice(0, 6));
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
        void submitSmsCode(joined);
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
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
    if (pasted.length === 6) {
      void submitSmsCode(pasted);
    }
  }

  const fullCode = digits.join('');

  return (
    <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-kickoff sm:p-8">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-950 text-snap-green">
        <Phone className="h-7 w-7" />
      </span>

      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-[11px] font-extrabold text-snap-green-deep">
        <ShieldCheck className="h-3.5 w-3.5" />
        {t('Verificación Obligatoria por SMS', 'Required SMS Verification')}
      </div>

      <h2 className="mt-3 text-2xl font-black tracking-tight text-slate-950">
        {t(titleEs, titleEn)}
      </h2>

      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        {t(subtitleEs, subtitleEn)}
      </p>

      {/* Contenedor invisible para reCAPTCHA */}
      <div ref={recaptchaContainerRef} className="hidden" aria-hidden="true" />

      {!confirmationResult ? (
        <form onSubmit={handleSendSubmit} className="mt-6 space-y-4 text-left">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              {t('Número de teléfono móvil *', 'Mobile phone number *')}
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="tel"
                required
                autoComplete="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setFeedback(null);
                }}
                placeholder="+1 (402) 555-0194"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {t(
                'Si es de EE.UU. escribe 10 dígitos, o incluye +código de país (ej. +1, +52).',
                'Enter 10 digits for US numbers, or include +country code (e.g. +1, +52).'
              )}
            </p>
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={sending || phoneInput.replace(/\D/g, '').length < 7}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('Enviando código SMS...', 'Sending SMS code...')}
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                {t('Enviar Código SMS de Verificación', 'Send SMS Verification Code')}
              </>
            )}
          </button>

          {onBack && (
            <button
              type="button"
              onClick={() => {
                clearPhoneRecaptcha();
                onBack();
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t(backLabelEs, backLabelEn)}
            </button>
          )}
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitSmsCode(fullCode);
          }}
          className="mt-5 space-y-5"
        >
          <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs font-bold text-slate-900">
            <Phone className="h-3.5 w-3.5 text-snap-green-dark" />
            {formattedPhone || phoneInput}
            <button
              type="button"
              onClick={() => {
                clearPhoneRecaptcha();
                setConfirmationResult(null);
                setDigits(['', '', '', '', '', '']);
                setFeedback(null);
              }}
              className="ml-1 inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 font-sans text-[10px] font-extrabold text-snap-green-dark hover:bg-snap-green-soft"
            >
              <Edit3 className="h-3 w-3" />
              {t('Cambiar', 'Edit')}
            </button>
          </div>

          <div>
            <label className="mb-2 block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Código SMS de 6 dígitos', '6-digit SMS code')}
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
                  aria-label={`${t('Dígito SMS', 'SMS Digit')} ${idx + 1}`}
                  className="h-14 w-full rounded-2xl border-2 border-slate-200 bg-white text-center font-mono text-2xl font-black text-slate-950 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/25 disabled:opacity-60"
                />
              ))}
            </div>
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
              disabled={verifying || fullCode.length !== 6}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
            >
              {verifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('Verificando código...', 'Verifying code...')}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {t('Confirmar Teléfono y Continuar', 'Confirm Phone & Continue')}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={sending || cooldown > 0}
              onClick={() => void sendSmsCode(formattedPhone || phoneInput)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-bold text-slate-800 transition hover:border-snap-green hover:text-snap-green-dark disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {sending
                ? t('Reenviando SMS...', 'Resending SMS...')
                : cooldown > 0
                  ? t(`Reenviar SMS en ${cooldown}s`, `Resend SMS in ${cooldown}s`)
                  : t('Reenviar código SMS', 'Resend SMS code')}
            </button>

            {onBack && (
              <button
                type="button"
                onClick={() => {
                  clearPhoneRecaptcha();
                  onBack();
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t(backLabelEs, backLabelEn)}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

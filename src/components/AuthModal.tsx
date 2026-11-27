'use client';

import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, User as UserIcon, Mail, Lock, Phone, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import {
  isFirebaseClientConfigured,
  sendFirebasePasswordReset,
  signInWithFirebaseEmail,
  signInWithGooglePopup,
} from '@/lib/firebase-client';
import { useLanguage } from './LanguageProvider';
import EmailVerificationGate from './EmailVerificationGate';
import type { UserProfile } from '@/types/snapfix';

interface AuthModalProps {
  open: boolean;
  defaultTab?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export default function AuthModal({
  open,
  defaultTab = 'login',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const { locale, t } = useLanguage();
  const [tab, setTab] = useState<'login' | 'register'>(defaultTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<{
    email: string;
    mode: 'just_registered' | 'unverified';
  } | null>(null);

  useEffect(() => {
    setTab(defaultTab);
    setError(null);
    setShowPassword(false);
    setResetOpen(false);
    setResetSuccess(null);
    setVerifyState(null);
  }, [defaultTab, open]);

  if (!open) return null;

  if (verifyState) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
        <div className="relative w-full max-w-md">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Cerrar', 'Close')}
            className="absolute right-4 top-4 z-10 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
          <EmailVerificationGate
            email={verifyState.email}
            mode={verifyState.mode}
            role="CLIENT"
            onVerified={(verifiedUser) => {
              if (verifiedUser) {
                onAuthenticated(verifiedUser);
              } else {
                onClose();
              }
            }}
            onBack={() => {
              setVerifyState(null);
              setTab('login');
            }}
          />
        </div>
      </div>
    );
  }

  async function handlePasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setResetSuccess(null);
    try {
      await sendFirebasePasswordReset(resetEmail);
      const target = resetEmail.trim().toLowerCase();
      setResetSuccess(
        t(
          `Correo de restablecimiento enviado a ${target}. Revisa tu bandeja o spam.`,
          `Password reset email sent to ${target}. Check your inbox or spam folder.`
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo enviar el correo de restablecimiento.',
              'Could not send password reset email.'
            )
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (tab === 'login') {
        const fb = await signInWithFirebaseEmail(email, password);
        if (fb.result && !fb.result.emailVerified) {
          setVerifyState({ email: fb.result.email, mode: 'unverified' });
          return;
        }
        const res = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'email',
            email,
            password,
            firebaseIdToken: fb.result?.idToken,
          }),
        });
        onAuthenticated(res.user);
      } else {
        // NO crea cuenta en Firebase Auth ni Firestore hasta validar el PIN de 6 dígitos enviado al correo
        const res = await apiFetch<{
          user?: UserProfile;
          pendingEmail?: string;
          requiresEmailVerification?: boolean;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            phone,
            password,
            locale,
          }),
        });
        if (res.requiresEmailVerification || !res.user) {
          setVerifyState({
            email: res.pendingEmail || email.trim().toLowerCase(),
            mode: 'just_registered',
          });
          return;
        }
        onAuthenticated(res.user);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t('Error de autenticación', 'Authentication error');
      if (
        msg.toLowerCase().includes('no verificado') ||
        msg.toLowerCase().includes('not verified')
      ) {
        setVerifyState({ email: email.trim().toLowerCase(), mode: 'unverified' });
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleAuth() {
    setSubmitting(true);
    setError(null);
    try {
      if (!isFirebaseClientConfigured) {
        throw new Error(
          t(
            'El acceso con Google no está disponible en este momento.',
            'Google sign-in is currently unavailable.'
          )
        );
      }
      const googleUser = await signInWithGooglePopup();
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'google',
          email: googleUser.email,
          name: googleUser.name,
          avatarUrl: googleUser.avatarUrl,
          firebaseIdToken: googleUser.idToken,
        }),
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('No se pudo conectar con Google', 'Could not sign in with Google')
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Cerrar', 'Close')}
          className="absolute right-5 top-5 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-semibold text-snap-green-dark">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('Portal de Clientes UniversSolder', 'UniversSolder Client Portal')}
          </div>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {tab === 'login'
              ? t('Iniciar Sesión (Cliente)', 'Sign In (Client)')
              : t('Crear Perfil de Cliente', 'Create Client Profile')}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'Si eres Técnico o Admin Máster, ingresa con tu PIN de 6 dígitos desde la bienvenida.',
              'If you are a Technician or Master Admin, enter your 6-digit PIN from the welcome screen.'
            )}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setResetOpen(false);
              setResetSuccess(null);
              setError(null);
            }}
            className={`rounded-xl py-2 text-sm font-semibold transition ${
              tab === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {t('Iniciar Sesión', 'Sign In')}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setResetOpen(false);
              setResetSuccess(null);
              setError(null);
            }}
            className={`rounded-xl py-2 text-sm font-semibold transition ${
              tab === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {t('Crear Cuenta', 'Create Account')}
          </button>
        </div>

        {resetOpen ? (
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              {t(
                'Ingresa tu correo registrado y te enviaremos un enlace para restablecer tu contraseña.',
                'Enter your registered email and we will send you a link to reset your password.'
              )}
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {t('Correo electrónico', 'Email address')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder={t('nombre@correo.com', 'name@email.com')}
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {resetSuccess && (
              <div className="rounded-xl border border-snap-green-border bg-snap-green-soft px-3.5 py-2.5 text-xs font-semibold text-snap-green-deep">
                {resetSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl bg-snap-green py-3 text-sm font-bold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              {submitting
                ? t('Enviando correo...', 'Sending email...')
                : t('Enviar enlace de restablecimiento', 'Send password reset link')}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetOpen(false);
                setError(null);
                setResetSuccess(null);
              }}
              className="w-full py-1.5 text-xs font-bold text-slate-500 hover:text-slate-950"
            >
              {t('← Volver a iniciar sesión', '← Back to sign in')}
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleAuth}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
              {t('Continuar con Google', 'Continue with Google')}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-medium text-slate-400">
                {t('o con tu correo', 'or with email')}
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {tab === 'register' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {t('Nombre completo', 'Full name')}
                    </label>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Laura Gómez"
                        className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {t('Teléfono (opcional)', 'Phone (optional)')}
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(402) 555-0199"
                        className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('Correo electrónico', 'Email address')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('nombre@correo.com', 'name@email.com')}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('Contraseña', 'Password')}
                  </label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setResetOpen(true);
                        setError(null);
                        setResetSuccess(null);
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
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm text-slate-900 outline-none transition focus:border-snap-green focus:ring-2 focus:ring-snap-green/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? t('Ocultar contraseña', 'Hide password')
                        : t('Mostrar contraseña', 'Show password')
                    }
                    className="absolute right-2.5 top-2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-2xl bg-snap-green py-3 text-sm font-bold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                {submitting
                  ? t('Procesando...', 'Processing...')
                  : tab === 'login'
                    ? t('Entrar al Portal de Clientes', 'Enter Client Portal')
                    : t('Crear Cuenta y Recibir PIN', 'Create Account & Get PIN')}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

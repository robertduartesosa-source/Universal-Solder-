'use client';

import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  setPersistence,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const GOOGLE_REDIRECT_STORAGE_KEY = 'universsolder_google_redirect_ctx';

export const isFirebaseClientConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

function isEnClient(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function ct(es: string, en: string): string {
  return isEnClient() ? en : es;
}

function applyCurrentAuthLanguage(auth: Auth) {
  auth.languageCode = isEnClient() ? 'en' : 'es';
}

export async function applyFirebasePersistence(
  auth: Auth,
  keepSignedIn = true
): Promise<void> {
  try {
    await setPersistence(
      auth,
      keepSignedIn ? browserLocalPersistence : browserSessionPersistence
    );
  } catch {
    // Algunos contextos privados bloquean IndexedDB; Firebase aplica respaldo seguro automáticamente
  }
}

export function getFirebaseApp(): FirebaseApp {
  if (!isFirebaseClientConfigured) {
    throw new Error(
      ct(
        'El servicio de autenticación no está disponible en este momento.',
        'Authentication service is currently unavailable.'
      )
    );
  }
  return getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export interface FirebaseAuthResult {
  uid: string;
  email: string;
  phoneNumber?: string;
  name: string;
  avatarUrl?: string;
  idToken: string;
  emailVerified: boolean;
  isAnonymous?: boolean;
}

export interface GoogleRedirectContext {
  role: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  pinToken?: string;
  masterPinToken?: string;
  name?: string;
  phone?: string;
  specialty?: string;
  nextPath?: string;
  keepSignedIn?: boolean;
}

export async function signInWithFirebaseEmail(
  email: string,
  password: string,
  keepSignedIn = true
): Promise<{ result?: FirebaseAuthResult; configNotReady?: boolean }> {
  if (!isFirebaseClientConfigured) return { configNotReady: true };
  try {
    const auth = getFirebaseAuth();
    applyCurrentAuthLanguage(auth);
    await applyFirebasePersistence(auth, keepSignedIn);

    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    await credential.user.reload();
    const freshUser = auth.currentUser ?? credential.user;
    const idToken = await freshUser.getIdToken(true);

    return {
      result: {
        uid: freshUser.uid,
        email: freshUser.email || email.trim().toLowerCase(),
        phoneNumber: freshUser.phoneNumber || undefined,
        name: freshUser.displayName || email.split('@')[0],
        avatarUrl: freshUser.photoURL || undefined,
        idToken,
        emailVerified: freshUser.emailVerified,
      },
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (
      code === 'auth/configuration-not-found' ||
      code === 'auth/operation-not-allowed' ||
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password'
    ) {
      return { configNotReady: true };
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        ct(
          'Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.',
          'Too many failed attempts. Please wait a few minutes and try again.'
        )
      );
    }
    throw err;
  }
}

async function buildGoogleResult(user: FirebaseUser): Promise<FirebaseAuthResult> {
  if (!user.email) {
    throw new Error(
      ct(
        'Tu cuenta de Google no devolvió un correo electrónico válido.',
        'Your Google account did not return a valid email address.'
      )
    );
  }
  const idToken = await user.getIdToken(true);
  return {
    uid: user.uid,
    email: user.email,
    phoneNumber: user.phoneNumber || undefined,
    name: user.displayName || user.email.split('@')[0],
    avatarUrl: user.photoURL || undefined,
    idToken,
    emailVerified: true,
  };
}

/**
 * Inicia sesión o registro con Google usando ventana emergente (popup) y respaldo automático
 * con redirección si el navegador bloquea ventanas emergentes (móviles / Safari / PWA).
 */
export async function signInWithGoogle(
  redirectContext?: GoogleRedirectContext
): Promise<{ result?: FirebaseAuthResult; redirected?: boolean }> {
  const auth = getFirebaseAuth();
  applyCurrentAuthLanguage(auth);
  await applyFirebasePersistence(auth, redirectContext?.keepSignedIn !== false);
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const credential = await signInWithPopup(auth, provider);
    const result = await buildGoogleResult(credential.user);
    return { result };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      if (typeof window !== 'undefined' && redirectContext) {
        try {
          window.sessionStorage.setItem(
            GOOGLE_REDIRECT_STORAGE_KEY,
            JSON.stringify(redirectContext)
          );
        } catch {
          // Ignora si sessionStorage está restringido
        }
      }
      await signInWithRedirect(auth, provider);
      return { redirected: true };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        ct(
          'Cerraste la ventana de inicio de sesión de Google.',
          'You closed the Google sign-in window.'
        )
      );
    }
    if (code === 'auth/configuration-not-found' || code === 'auth/operation-not-allowed') {
      throw new Error(
        ct(
          'El inicio de sesión con Google no está disponible en este momento.',
          'Google sign-in is currently unavailable.'
        )
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        ct(
          'Este dominio aún no está autorizado para iniciar sesión con Google. Recarga la página o intenta en unos segundos.',
          'This domain is not authorized for Google sign-in yet. Refresh or try again shortly.'
        )
      );
    }
    if (code === 'auth/account-exists-with-different-credential') {
      throw new Error(
        ct(
          'Ya existe una cuenta con ese correo usando otro método de acceso. Inicia sesión con correo y contraseña.',
          'An account already exists with this email using another sign-in method. Sign in with email and password.'
        )
      );
    }
    if (code === 'auth/network-request-failed') {
      throw new Error(
        ct(
          'Error de conexión al contactar Google. Revisa tu internet e intenta nuevamente.',
          'Network error contacting Google. Check your connection and try again.'
        )
      );
    }
    throw err;
  }
}

export async function signInWithGooglePopup(): Promise<FirebaseAuthResult> {
  const res = await signInWithGoogle();
  if (!res.result) {
    throw new Error(
      ct('Redirigiendo a Google...', 'Redirecting to Google...')
    );
  }
  return res.result;
}

/**
 * Completa el acceso con Google si el navegador volvió de un flujo `signInWithRedirect`.
 */
export async function consumePendingGoogleRedirect(): Promise<{
  result: FirebaseAuthResult;
  context: GoogleRedirectContext;
} | null> {
  if (!isFirebaseClientConfigured || typeof window === 'undefined') return null;

  let storedContext: GoogleRedirectContext | null = null;
  try {
    const raw = window.sessionStorage.getItem(GOOGLE_REDIRECT_STORAGE_KEY);
    if (raw) {
      storedContext = JSON.parse(raw) as GoogleRedirectContext;
    }
  } catch {
    storedContext = null;
  }

  try {
    const auth = getFirebaseAuth();
    const redirectRes = await getRedirectResult(auth);
    if (!redirectRes?.user) {
      return null;
    }
    try {
      window.sessionStorage.removeItem(GOOGLE_REDIRECT_STORAGE_KEY);
    } catch {
      // No crítico
    }
    const result = await buildGoogleResult(redirectRes.user);
    return {
      result,
      context: storedContext ?? { role: 'CLIENT' },
    };
  } catch {
    return null;
  }
}

/**
 * Formatea un número telefónico al estándar internacional E.164 (ej. +14025550194).
 * Si se ingresan 10 dígitos sin prefijo, asume código de EE.UU./Canadá (+1).
 */
export function formatPhoneToE164(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    throw new Error(
      ct(
        'Ingresa tu número de teléfono con código de país (ej. +1 402 555 0194).',
        'Enter your phone number with country code (e.g. +1 402 555 0194).'
      )
    );
  }
  if (trimmed.startsWith('+')) {
    if (digits.length < 8 || digits.length > 15) {
      throw new Error(
        ct(
          'El número internacional debe tener entre 8 y 15 dígitos (ej. +14025550194).',
          'International phone numbers must have 8 to 15 digits (e.g. +14025550194).'
        )
      );
    }
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }
  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  throw new Error(
    ct(
      'Ingresa un número de teléfono válido (10 dígitos para EE.UU. o con prefijo +código de país).',
      'Enter a valid phone number (10 digits for US or include +country code).'
    )
  );
}

let activePhoneRecaptcha: RecaptchaVerifier | null = null;

export function clearPhoneRecaptcha(): void {
  if (activePhoneRecaptcha) {
    try {
      activePhoneRecaptcha.clear();
    } catch {
      // Ignora si el nodo ya se desmontó
    }
    activePhoneRecaptcha = null;
  }
}

/**
 * Envía el código SMS de verificación usando reCAPTCHA invisible.
 */
export async function sendFirebasePhoneCode(
  rawPhone: string,
  containerElement: HTMLElement,
  keepSignedIn = true
): Promise<{ confirmation: ConfirmationResult; formattedPhone: string }> {
  if (!isFirebaseClientConfigured) {
    throw new Error(
      ct(
        'El acceso por teléfono no está disponible en este momento.',
        'Phone sign-in is currently unavailable.'
      )
    );
  }
  const formattedPhone = formatPhoneToE164(rawPhone);
  const auth = getFirebaseAuth();
  applyCurrentAuthLanguage(auth);
  await applyFirebasePersistence(auth, keepSignedIn);

  clearPhoneRecaptcha();
  containerElement.innerHTML = '';

  const verifier = new RecaptchaVerifier(auth, containerElement, {
    size: 'invisible',
  });
  activePhoneRecaptcha = verifier;

  try {
    const confirmation = await signInWithPhoneNumber(auth, formattedPhone, verifier);
    return { confirmation, formattedPhone };
  } catch (err: unknown) {
    clearPhoneRecaptcha();
    const code = (err as { code?: string })?.code;
    if (code === 'auth/invalid-phone-number') {
      throw new Error(
        ct(
          'El número de teléfono no es válido. Usa el formato internacional (ej. +1 402 555 0194).',
          'Invalid phone number. Use international format (e.g. +1 402 555 0194).'
        )
      );
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        ct(
          'Has solicitado demasiados códigos SMS. Espera unos minutos e intenta nuevamente.',
          'Too many SMS code requests. Please wait a few minutes and try again.'
        )
      );
    }
    if (code === 'auth/quota-exceeded') {
      throw new Error(
        ct(
          'Se alcanzó el límite diario de mensajes SMS. Intenta con Google, correo o más tarde.',
          'Daily SMS quota reached. Try Google, email, or again later.'
        )
      );
    }
    if (code === 'auth/billing-not-enabled') {
      throw new Error(
        ct(
          'El envío de SMS reales requiere plan de facturación activo en el proveedor (o usar un número de prueba configurado).',
          'Real SMS delivery requires an active billing plan on the auth provider (or a configured test number).'
        )
      );
    }
    if (code === 'auth/captcha-check-failed') {
      throw new Error(
        ct(
          'No se pudo validar la verificación de seguridad. Intenta nuevamente.',
          'Security verification failed. Please try again.'
        )
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        ct(
          'Este dominio no está autorizado para verificación por teléfono.',
          'This domain is not authorized for phone verification.'
        )
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        ct(
          'El acceso por teléfono SMS o esta región no está habilitada actualmente.',
          'Phone SMS sign-in or this region is not currently enabled.'
        )
      );
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : ct(
            'No se pudo enviar el código SMS. Verifica el número e intenta nuevamente.',
            'Could not send SMS code. Check the number and try again.'
          )
    );
  }
}

export async function confirmFirebasePhoneCode(
  confirmation: ConfirmationResult,
  code: string
): Promise<FirebaseAuthResult> {
  const cleanedCode = code.replace(/\D/g, '').trim();
  if (cleanedCode.length < 6) {
    throw new Error(
      ct('Ingresa el código SMS de 6 dígitos.', 'Enter the 6-digit SMS code.')
    );
  }
  try {
    const credential = await confirmation.confirm(cleanedCode);
    const user = credential.user;
    const idToken = await user.getIdToken(true);
    clearPhoneRecaptcha();
    return {
      uid: user.uid,
      email: user.email || '',
      phoneNumber: user.phoneNumber || undefined,
      name: user.displayName || user.phoneNumber || '',
      avatarUrl: user.photoURL || undefined,
      idToken,
      emailVerified: true,
    };
  } catch (err: unknown) {
    const errCode = (err as { code?: string })?.code;
    if (errCode === 'auth/invalid-verification-code') {
      throw new Error(
        ct(
          'El código SMS ingresado es incorrecto. Verifica los 6 dígitos.',
          'The SMS code entered is incorrect. Please check the 6 digits.'
        )
      );
    }
    if (errCode === 'auth/code-expired') {
      throw new Error(
        ct(
          'El código SMS expiró. Solicita un nuevo código.',
          'The SMS code expired. Request a new code.'
        )
      );
    }
    throw err;
  }
}

/**
 * Inicia sesión de forma anónima (invitado) con el proveedor Anónimo habilitado.
 */
export async function signInFirebaseAnonymously(
  keepSignedIn = true
): Promise<FirebaseAuthResult> {
  if (!isFirebaseClientConfigured) {
    throw new Error(
      ct(
        'El acceso anónimo no está disponible en este momento.',
        'Anonymous sign-in is currently unavailable.'
      )
    );
  }
  const auth = getFirebaseAuth();
  applyCurrentAuthLanguage(auth);
  await applyFirebasePersistence(auth, keepSignedIn);
  try {
    const credential = await signInAnonymously(auth);
    const user = credential.user;
    const idToken = await user.getIdToken(true);
    return {
      uid: user.uid,
      email: '',
      name: '',
      idToken,
      emailVerified: true,
      isAnonymous: true,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      throw new Error(
        ct(
          'El acceso anónimo no está habilitado en este momento.',
          'Anonymous sign-in is not currently enabled.'
        )
      );
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : ct(
            'No se pudo iniciar acceso anónimo. Intenta nuevamente.',
            'Could not complete anonymous sign-in. Please try again.'
          )
    );
  }
}

/**
 * Espera a que el estado de autenticación del cliente esté listo y retorna el usuario actual.
 */
export function waitForCurrentFirebaseUser(): Promise<FirebaseUser | null> {
  if (!isFirebaseClientConfigured) return Promise.resolve(null);
  const auth = getFirebaseAuth();
  if (auth.currentUser) return Promise.resolve(auth.currentUser);

  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      unsubscribe();
      resolve(fbUser);
    });
  });
}

/**
 * Refresca el estado de verificación del usuario actual usando user.reload()
 * y devuelve un ID token actualizado si ya fue verificado.
 */
export async function reloadFirebaseEmailVerification(): Promise<{
  hasUser: boolean;
  emailVerified: boolean;
  isGoogleProvider: boolean;
  isAutoVerifiedProvider: boolean;
  email?: string;
  idToken?: string;
}> {
  if (!isFirebaseClientConfigured) {
    return {
      hasUser: false,
      emailVerified: false,
      isGoogleProvider: false,
      isAutoVerifiedProvider: false,
    };
  }
  const currentUser = await waitForCurrentFirebaseUser();
  if (!currentUser) {
    return {
      hasUser: false,
      emailVerified: false,
      isGoogleProvider: false,
      isAutoVerifiedProvider: false,
    };
  }

  await currentUser.reload();
  const auth = getFirebaseAuth();
  const refreshed = auth.currentUser ?? currentUser;
  const isGoogleProvider = refreshed.providerData.some(
    (p) => p.providerId === 'google.com'
  );
  const isPhoneProvider =
    Boolean(refreshed.phoneNumber) ||
    refreshed.providerData.some((p) => p.providerId === 'phone');
  const isAutoVerifiedProvider =
    isGoogleProvider || isPhoneProvider || refreshed.isAnonymous;
  const emailVerified = isAutoVerifiedProvider || refreshed.emailVerified;
  const idToken = emailVerified ? await refreshed.getIdToken(true) : undefined;

  return {
    hasUser: true,
    emailVerified,
    isGoogleProvider,
    isAutoVerifiedProvider,
    email: refreshed.email || undefined,
    idToken,
  };
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  const cleanedEmail = email.trim().toLowerCase();
  if (!cleanedEmail || !cleanedEmail.includes('@')) {
    throw new Error(
      ct(
        'Ingresa un correo electrónico válido para restablecer tu contraseña.',
        'Enter a valid email address to reset your password.'
      )
    );
  }
  if (!isFirebaseClientConfigured) {
    throw new Error(
      ct(
        'El servicio de restablecimiento no está disponible en este momento.',
        'Password reset service is currently unavailable.'
      )
    );
  }

  const auth = getFirebaseAuth();
  applyCurrentAuthLanguage(auth);

  try {
    await sendPasswordResetEmail(
      auth,
      cleanedEmail,
      typeof window !== 'undefined'
        ? { url: `${window.location.origin}/` }
        : undefined
    );
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/invalid-email') {
      throw new Error(
        ct(
          'El formato del correo electrónico no es válido.',
          'The email address format is invalid.'
        )
      );
    }
    if (code === 'auth/user-not-found') {
      throw new Error(
        ct(
          'No encontramos una cuenta registrada con ese correo.',
          'We could not find an account registered with that email.'
        )
      );
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        ct(
          'Has solicitado demasiados correos. Espera unos minutos e intenta de nuevo.',
          'You requested too many emails. Please wait a few minutes and try again.'
        )
      );
    }
    if (code === 'auth/configuration-not-found' || code === 'auth/operation-not-allowed') {
      throw new Error(
        ct(
          'El restablecimiento por correo no está disponible en este momento.',
          'Email password reset is currently unavailable.'
        )
      );
    }
    throw new Error(
      ct(
        'No se pudo enviar el correo de restablecimiento. Intenta nuevamente.',
        'Could not send password reset email. Please try again.'
      )
    );
  }
}

export async function signOutFirebase(): Promise<void> {
  clearPhoneRecaptcha();
  if (!isFirebaseClientConfigured) return;
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // Sin sesión activa
  }
}

'use client';

import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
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
  name: string;
  avatarUrl?: string;
  idToken: string;
  emailVerified: boolean;
}

export async function signInWithFirebaseEmail(
  email: string,
  password: string
): Promise<{ result?: FirebaseAuthResult; configNotReady?: boolean }> {
  if (!isFirebaseClientConfigured) return { configNotReady: true };
  try {
    const auth = getFirebaseAuth();
    applyCurrentAuthLanguage(auth);

    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    await credential.user.reload();
    const freshUser = auth.currentUser ?? credential.user;
    const idToken = await freshUser.getIdToken(true);

    return {
      result: {
        uid: freshUser.uid,
        email: freshUser.email || email.trim().toLowerCase(),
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

export async function signInWithGooglePopup(): Promise<FirebaseAuthResult> {
  const auth = getFirebaseAuth();
  applyCurrentAuthLanguage(auth);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const credential = await signInWithPopup(auth, provider);
    const user = credential.user;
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
      name: user.displayName || user.email.split('@')[0],
      avatarUrl: user.photoURL || undefined,
      idToken,
      emailVerified: true,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user') {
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
          'Este dominio no está autorizado para iniciar sesión con Google.',
          'This domain is not authorized for Google sign-in.'
        )
      );
    }
    throw err;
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
  email?: string;
  idToken?: string;
}> {
  if (!isFirebaseClientConfigured) {
    return { hasUser: false, emailVerified: false, isGoogleProvider: false };
  }
  const currentUser = await waitForCurrentFirebaseUser();
  if (!currentUser) {
    return { hasUser: false, emailVerified: false, isGoogleProvider: false };
  }

  await currentUser.reload();
  const auth = getFirebaseAuth();
  const refreshed = auth.currentUser ?? currentUser;
  const isGoogleProvider = refreshed.providerData.some(
    (p) => p.providerId === 'google.com'
  );
  const emailVerified = isGoogleProvider || refreshed.emailVerified;
  const idToken = emailVerified ? await refreshed.getIdToken(true) : undefined;

  return {
    hasUser: true,
    emailVerified,
    isGoogleProvider,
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
  if (!isFirebaseClientConfigured) return;
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // Sin sesión activa
  }
}

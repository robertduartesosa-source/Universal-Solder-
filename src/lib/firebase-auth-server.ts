/**
 * Helper de servidor para Firebase Authentication (Proyecto: workshop-3360c).
 * Verifica ID Tokens reales de Firebase Auth (Correo, Google, Teléfono y Anónimo)
 * y respalda altas de cuentas verificadas por PIN.
 */

import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';

const IDENTITY_TOOLKIT_BASE = 'https://identitytoolkit.googleapis.com/v1';

function getFirebaseWebApiKey(): string | null {
  return process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || null;
}

export interface VerifiedFirebaseTokenUser {
  uid: string;
  email?: string;
  phoneNumber?: string;
  displayName?: string;
  photoUrl?: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  providerIds: string[];
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseTokenUser | null> {
  if (!idToken || idToken.trim().length < 10) return null;

  const apiKey = getFirebaseWebApiKey();
  if (apiKey) {
    try {
      const res = await fetch(
        `${IDENTITY_TOOLKIT_BASE}/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          users?: Array<{
            localId?: string;
            email?: string;
            phoneNumber?: string;
            displayName?: string;
            photoUrl?: string;
            emailVerified?: boolean;
            providerUserInfo?: Array<{ providerId?: string; phoneNumber?: string }>;
          }>;
        };
        const account = data.users?.[0];
        if (account?.localId) {
          const providerIds = (account.providerUserInfo ?? [])
            .map((p) => p.providerId)
            .filter((id): id is string => Boolean(id));
          const phoneFromProvider = (account.providerUserInfo ?? []).find(
            (p) => p.phoneNumber
          )?.phoneNumber;
          const phoneNumber = account.phoneNumber || phoneFromProvider || undefined;
          const email = account.email ? account.email.trim().toLowerCase() : undefined;
          const isAnonymous =
            providerIds.length === 0 && !email && !phoneNumber;

          return {
            uid: account.localId,
            email,
            phoneNumber,
            displayName: account.displayName || undefined,
            photoUrl: account.photoUrl || undefined,
            emailVerified:
              Boolean(account.emailVerified) ||
              providerIds.includes('google.com') ||
              providerIds.includes('phone') ||
              Boolean(phoneNumber) ||
              isAnonymous,
            isAnonymous,
            providerIds,
          };
        }
      }
    } catch {
      // Intenta respaldo con Firebase Admin SDK si está configurado
    }
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return null;

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    const signInProvider = decoded.firebase?.sign_in_provider;
    const providerIds = signInProvider ? [signInProvider] : [];
    const email = decoded.email ? decoded.email.trim().toLowerCase() : undefined;
    const phoneNumber =
      typeof decoded.phone_number === 'string' && decoded.phone_number.trim()
        ? decoded.phone_number.trim()
        : undefined;
    const isAnonymous =
      signInProvider === 'anonymous' || (!email && !phoneNumber && providerIds.length === 0);

    return {
      uid: decoded.uid,
      email,
      phoneNumber,
      displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
      photoUrl: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      emailVerified:
        Boolean(decoded.email_verified) ||
        signInProvider === 'google.com' ||
        signInProvider === 'phone' ||
        Boolean(phoneNumber) ||
        isAnonymous,
      isAnonymous,
      providerIds,
    };
  } catch {
    return null;
  }
}

/**
 * Respaldo para crear la cuenta en Firebase Authentication tras validar el PIN de 6 dígitos
 * si el Admin SDK no estuviera disponible.
 */
export async function createFirebaseAuthUser(input: {
  email: string;
  password: string;
  displayName?: string;
  sendVerificationEmail?: boolean;
}): Promise<{
  uid: string;
  idToken?: string;
  errorCode?: string;
} | null> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `${IDENTITY_TOOLKIT_BASE}/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: input.email.trim().toLowerCase(),
          password: input.password,
          returnSecureToken: true,
        }),
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      localId?: string;
      idToken?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.localId) {
      if (data.error?.message) {
        return { uid: '', errorCode: data.error.message };
      }
      return null;
    }

    if (input.displayName && data.idToken) {
      await fetch(
        `${IDENTITY_TOOLKIT_BASE}/accounts:update?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: data.idToken,
            displayName: input.displayName,
            returnSecureToken: false,
          }),
        }
      ).catch(() => {});
    }

    return { uid: data.localId, idToken: data.idToken };
  } catch {
    return null;
  }
}

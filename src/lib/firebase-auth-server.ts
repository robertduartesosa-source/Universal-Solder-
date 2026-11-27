/**
 * Helper de servidor para Firebase Authentication (Proyecto: workshop-3360c).
 * Verifica ID Tokens reales de Firebase Auth y respalda altas de cuentas verificadas por PIN.
 */

const IDENTITY_TOOLKIT_BASE = 'https://identitytoolkit.googleapis.com/v1';

function getFirebaseWebApiKey(): string | null {
  return process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || null;
}

export interface VerifiedFirebaseTokenUser {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
  emailVerified: boolean;
  providerIds: string[];
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseTokenUser | null> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey || !idToken) return null;

  try {
    const res = await fetch(
      `${IDENTITY_TOOLKIT_BASE}/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const account = data.users?.[0];
    if (!account?.localId || !account?.email) return null;
    const providerIds = (account.providerUserInfo ?? [])
      .map((p) => p.providerId)
      .filter((id): id is string => Boolean(id));
    return {
      uid: account.localId,
      email: account.email.toLowerCase(),
      displayName: account.displayName,
      photoUrl: account.photoUrl,
      emailVerified: Boolean(account.emailVerified) || providerIds.includes('google.com'),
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

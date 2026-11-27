import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

interface ServiceAccountShape {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
}

interface CachedAdminState {
  checked: boolean;
  serviceAccount: {
    projectId: string;
    clientEmail: string;
    privateKey: string;
  } | null;
  db: Firestore | null;
}

const adminGlobal = globalThis as unknown as {
  __snapfixFirebaseAdmin?: CachedAdminState;
};

function getAdminState(): CachedAdminState {
  if (!adminGlobal.__snapfixFirebaseAdmin) {
    adminGlobal.__snapfixFirebaseAdmin = {
      checked: false,
      serviceAccount: null,
      db: null,
    };
  }
  return adminGlobal.__snapfixFirebaseAdmin;
}

function loadServiceAccount(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const state = getAdminState();
  if (state.checked) {
    return state.serviceAccount;
  }
  state.checked = true;

  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const envClientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const envPrivateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (envProjectId && envClientEmail && envPrivateKey) {
    state.serviceAccount = {
      projectId: envProjectId,
      clientEmail: envClientEmail,
      privateKey: envPrivateKey.replace(/\\n/g, '\n'),
    };
    return state.serviceAccount;
  }

  // También detecta automáticamente el archivo JSON de cuenta de servicio si se colocó en firebase/service-account.json
  const candidatePaths = [
    path.join(process.cwd(), 'firebase', 'service-account.json'),
    path.join(process.cwd(), 'service-account.json'),
  ];

  for (const filePath of candidatePaths) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ServiceAccountShape;
      const projectId = parsed.project_id || parsed.projectId;
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKey = parsed.private_key || parsed.privateKey;
      if (projectId && clientEmail && privateKey) {
        state.serviceAccount = {
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n'),
        };
        return state.serviceAccount;
      }
    } catch (error) {
      console.error('[Firebase Admin] Error leyendo archivo de cuenta de servicio:', error);
    }
  }

  state.serviceAccount = null;
  return null;
}

export function isFirebaseAdminConfigured(): boolean {
  return loadServiceAccount() !== null;
}

export function getFirebaseAdminApp(): App | null {
  const creds = loadServiceAccount();
  if (!creds) return null;

  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: creds.projectId,
        clientEmail: creds.clientEmail,
        privateKey: creds.privateKey,
      }),
    });
  }

  return getApps()[0];
}

export function getFirebaseAdminFirestore(): Firestore | null {
  const state = getAdminState();
  if (state.db) return state.db;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  state.db = getFirestore(app);
  return state.db;
}

/**
 * Elimina permanentemente un usuario o técnico de Firebase Authentication
 * y revoca inmediatamente todos sus refresh tokens activos.
 */
export async function deleteUserFromFirebaseAuth(params: {
  uid?: string;
  email?: string;
}): Promise<{ deleted: boolean; alreadyMissing?: boolean; reason?: string }> {
  const app = getFirebaseAdminApp();
  if (!app) {
    return {
      deleted: false,
      reason: 'ADMIN_SDK_NOT_CONFIGURED',
    };
  }

  const adminAuth = getAuth(app);
  let targetUid: string | null = null;

  if (params.uid) {
    try {
      const record = await adminAuth.getUser(params.uid);
      targetUid = record.uid;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/user-not-found') {
        console.error('[Firebase Admin Auth] Error buscando por UID:', err);
      }
    }
  }

  if (!targetUid && params.email) {
    try {
      const record = await adminAuth.getUserByEmail(params.email.trim().toLowerCase());
      targetUid = record.uid;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        return { deleted: true, alreadyMissing: true };
      }
      return {
        deleted: false,
        reason: err instanceof Error ? err.message : 'Error consultando usuario en Firebase Auth',
      };
    }
  }

  if (!targetUid) {
    return { deleted: true, alreadyMissing: true };
  }

  try {
    await adminAuth.revokeRefreshTokens(targetUid).catch(() => {});
    await adminAuth.deleteUser(targetUid);
    return { deleted: true };
  } catch (err: unknown) {
    return {
      deleted: false,
      reason: err instanceof Error ? err.message : 'Error eliminando usuario en Firebase Auth',
    };
  }
}

export interface PendingTechClaims {
  pr: 'TECHNICIAN';
  ph: string;
  sp?: string;
  pn?: string;
}

/**
 * Guarda metadatos temporales en los custom claims del usuario pendiente de verificar su correo,
 * evitando escribir el registro en Firestore hasta que confirme su correo electrónico.
 */
export async function setPendingTechClaims(
  uid: string,
  claims: PendingTechClaims
): Promise<boolean> {
  const app = getFirebaseAdminApp();
  if (!app || !uid) return false;
  try {
    const adminAuth = getAuth(app);
    await adminAuth.setCustomUserClaims(uid, {
      pr: claims.pr,
      ph: claims.ph,
      ...(claims.sp ? { sp: claims.sp.slice(0, 80) } : {}),
      ...(claims.pn ? { pn: claims.pn.slice(0, 30) } : {}),
    });
    return true;
  } catch (err) {
    console.error('[Firebase Admin] Error guardando claims de técnico pendiente:', err);
    return false;
  }
}

export async function getPendingTechClaims(uid: string): Promise<PendingTechClaims | null> {
  const app = getFirebaseAdminApp();
  if (!app || !uid) return null;
  try {
    const record = await getAuth(app).getUser(uid);
    const c = record.customClaims as Record<string, unknown> | undefined;
    if (c?.pr === 'TECHNICIAN' && typeof c.ph === 'string') {
      return {
        pr: 'TECHNICIAN',
        ph: c.ph,
        sp: typeof c.sp === 'string' ? c.sp : undefined,
        pn: typeof c.pn === 'string' ? c.pn : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearPendingTechClaims(uid: string): Promise<void> {
  const app = getFirebaseAdminApp();
  if (!app || !uid) return;
  try {
    await getAuth(app).setCustomUserClaims(uid, {});
  } catch {
    // No crítico
  }
}

export async function findPendingTechByPin(pin: string): Promise<{
  uid: string;
  email: string;
  name: string;
  specialty?: string;
  phone?: string;
  pinHash: string;
} | null> {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  try {
    const list = await getAuth(app).listUsers(100);
    for (const u of list.users) {
      const c = u.customClaims as Record<string, unknown> | undefined;
      if (c?.pr === 'TECHNICIAN' && typeof c.ph === 'string' && u.email) {
        if (await bcrypt.compare(pin, c.ph)) {
          return {
            uid: u.uid,
            email: u.email.toLowerCase(),
            name: u.displayName || u.email.split('@')[0],
            specialty: typeof c.sp === 'string' ? c.sp : undefined,
            phone: typeof c.pn === 'string' ? c.pn : undefined,
            pinHash: c.ph,
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function isPinTakenByPendingTech(pin: string): Promise<boolean> {
  const match = await findPendingTechByPin(pin);
  return Boolean(match);
}

/**
 * Comprueba si un correo ya está registrado en Firebase Authentication.
 */
export async function doesEmailExistInFirebaseAuth(email: string): Promise<boolean> {
  const app = getFirebaseAdminApp();
  if (!app) return false;
  try {
    await getAuth(app).getUserByEmail(email.trim().toLowerCase());
    return true;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/user-not-found') return false;
    return false;
  }
}

/**
 * Completa la cuenta en Firebase Authentication SOLO después de que el correo haya sido verificado.
 * Si `preserveExistingPassword` es true (ej. un técnico que ya existe en Auth y está creando su perfil de cliente),
 * solo garantiza `emailVerified: true` sin sobrescribir la contraseña de su otro perfil.
 */
export async function finalizeVerifiedFirebaseAuthUser(input: {
  uid: string;
  password: string;
  displayName: string;
  preserveExistingPassword?: boolean;
}): Promise<boolean> {
  const app = getFirebaseAdminApp();
  if (!app || !input.uid) return false;
  try {
    if (input.preserveExistingPassword) {
      await getAuth(app).updateUser(input.uid, {
        emailVerified: true,
      });
      return true;
    }
    await getAuth(app).updateUser(input.uid, {
      password: input.password,
      displayName: input.displayName.trim(),
      emailVerified: true,
    });
    return true;
  } catch (error) {
    console.error('[finalizeVerifiedFirebaseAuthUser]', error);
    return false;
  }
}

/**
 * Crea o actualiza el usuario en Firebase Authentication con `emailVerified: true`
 * ÚNICAMENTE después de que el usuario haya ingresado correctamente su PIN de 6 dígitos.
 */
export async function ensureVerifiedFirebaseAuthUser(input: {
  email: string;
  password: string;
  displayName: string;
  preserveExistingPassword?: boolean;
}): Promise<{ uid: string; email: string } | null> {
  const app = getFirebaseAdminApp();
  if (!app) return null;

  const adminAuth = getAuth(app);
  const normalizedEmail = input.email.trim().toLowerCase();

  try {
    try {
      const existing = await adminAuth.getUserByEmail(normalizedEmail);
      if (input.preserveExistingPassword) {
        if (!existing.emailVerified) {
          await adminAuth.updateUser(existing.uid, { emailVerified: true });
        }
      } else {
        await adminAuth.updateUser(existing.uid, {
          password: input.password,
          displayName: input.displayName.trim(),
          emailVerified: true,
        });
      }
      return { uid: existing.uid, email: normalizedEmail };
    } catch (lookupErr: unknown) {
      const code = (lookupErr as { code?: string })?.code;
      if (code !== 'auth/user-not-found') {
        throw lookupErr;
      }
    }

    const created = await adminAuth.createUser({
      email: normalizedEmail,
      password: input.password,
      displayName: input.displayName.trim(),
      emailVerified: true,
    });
    return { uid: created.uid, email: normalizedEmail };
  } catch (error) {
    console.error('[ensureVerifiedFirebaseAuthUser]', error);
    return null;
  }
}

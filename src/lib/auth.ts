import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getRepository } from '@/lib/db';
import type { AuthProviderType, UserProfile, UserRole } from '@/types/snapfix';

export const SESSION_COOKIE_NAME = 'snapfix_session';
export const PENDING_REG_COOKIE_NAME = 'snapfix_pending_reg';
export const GUEST_QUOTE_COOKIE_NAME = 'snapfix_guest_quotes';
export const SESSION_PERSISTENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 días

export function buildSessionCookieOptions(keepSignedIn = true) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(keepSignedIn ? { maxAge: SESSION_PERSISTENT_MAX_AGE_SECONDS } : {}),
  };
}

export interface GuestQuotesPayload {
  purpose: 'GUEST_QUOTES';
  guestId: string;
  orderNumbers: string[];
}

export function isAutoVerifiedAuthProvider(provider?: string | null): boolean {
  return provider === 'google' || provider === 'phone' || provider === 'anonymous';
}

export function normalizeAuthProvider(provider?: unknown): AuthProviderType {
  if (provider === 'google' || provider === 'phone' || provider === 'anonymous') {
    return provider;
  }
  return 'email';
}

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.AUTH_JWT_SECRET?.trim() || 'snapfix-dev-secret-change-in-production-2026';
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  phone?: string;
  phoneVerified: boolean;
  name: string;
  role: UserRole;
  authProvider: AuthProviderType;
  emailVerified: boolean;
  keepSignedIn: boolean;
}

export function resolveUserPhoneVerified(user: {
  role: UserRole;
  authProvider?: AuthProviderType | string;
  phoneVerified?: boolean;
}): boolean {
  if (user.role !== 'CLIENT') return true;
  if (user.authProvider === 'phone') return true;
  return Boolean(user.phoneVerified);
}

export interface PendingRegistrationPayload {
  purpose: 'PENDING_REGISTRATION';
  role: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  email: string;
  name: string;
  phone?: string;
  specialty?: string;
  passwordHash: string;
  masterUserId?: string;
}

export interface TechPinGatePayload {
  techUserId: string | null;
  techEmail: string | null;
  techName: string | null;
  purpose: 'TECH_PIN_GATE';
}

export interface MasterPinGatePayload {
  masterUserId: string;
  purpose: 'MASTER_PIN_GATE';
}

export async function signSessionToken(
  user: UserProfile,
  options?: { keepSignedIn?: boolean }
): Promise<string> {
  const keepSignedIn = options?.keepSignedIn !== false;
  const emailVerified =
    user.role === 'ADMIN' ||
    isAutoVerifiedAuthProvider(user.authProvider) ||
    (user.role === 'TECHNICIAN' ? user.emailVerified !== false : Boolean(user.emailVerified));
  const phoneVerified = resolveUserPhoneVerified(user);
  return new SignJWT({
    userId: user.id,
    email: user.email || '',
    phone: user.phone || undefined,
    phoneVerified,
    name: user.name,
    role: user.role,
    authProvider: normalizeAuthProvider(user.authProvider),
    emailVerified,
    keepSignedIn,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(keepSignedIn ? '90d' : '12h')
    .sign(getJwtSecret());
}

export async function signPendingRegistrationToken(
  input: Omit<PendingRegistrationPayload, 'purpose'>
): Promise<string> {
  return new SignJWT({
    ...input,
    email: input.email.trim().toLowerCase(),
    purpose: 'PENDING_REGISTRATION',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getJwtSecret());
}

export async function verifyPendingRegistrationToken(
  token: string
): Promise<PendingRegistrationPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      payload.purpose !== 'PENDING_REGISTRATION' ||
      typeof payload.email !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.passwordHash !== 'string' ||
      (payload.role !== 'CLIENT' &&
        payload.role !== 'TECHNICIAN' &&
        payload.role !== 'MASTER_ADMIN')
    ) {
      return null;
    }
    return {
      purpose: 'PENDING_REGISTRATION',
      role: payload.role,
      email: payload.email.trim().toLowerCase(),
      name: payload.name,
      phone: typeof payload.phone === 'string' ? payload.phone : undefined,
      specialty: typeof payload.specialty === 'string' ? payload.specialty : undefined,
      passwordHash: payload.passwordHash,
      masterUserId:
        typeof payload.masterUserId === 'string' ? payload.masterUserId : undefined,
    };
  } catch {
    return null;
  }
}

export async function readPendingRegistrationCookie(): Promise<PendingRegistrationPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(PENDING_REG_COOKIE_NAME)?.value;
  if (!raw) return null;
  return verifyPendingRegistrationToken(raw);
}

export async function signGuestQuotesToken(input: {
  guestId: string;
  orderNumbers: string[];
}): Promise<string> {
  const uniqueOrders = Array.from(new Set(input.orderNumbers.filter(Boolean))).slice(-20);
  return new SignJWT({
    purpose: 'GUEST_QUOTES',
    guestId: input.guestId,
    orderNumbers: uniqueOrders,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifyGuestQuotesToken(
  token: string
): Promise<GuestQuotesPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      payload.purpose !== 'GUEST_QUOTES' ||
      typeof payload.guestId !== 'string' ||
      !Array.isArray(payload.orderNumbers)
    ) {
      return null;
    }
    return {
      purpose: 'GUEST_QUOTES',
      guestId: payload.guestId,
      orderNumbers: payload.orderNumbers.filter((x): x is string => typeof x === 'string'),
    };
  } catch {
    return null;
  }
}

export async function readGuestQuotesCookie(): Promise<GuestQuotesPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(GUEST_QUOTE_COOKIE_NAME)?.value;
  if (!raw) return null;
  return verifyGuestQuotesToken(raw);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return null;
    }
    const role = payload.role as UserRole;
    const authProvider = normalizeAuthProvider(payload.authProvider);
    return {
      userId: payload.userId,
      email: payload.email,
      phone: typeof payload.phone === 'string' ? payload.phone : undefined,
      phoneVerified:
        typeof payload.phoneVerified === 'boolean'
          ? payload.phoneVerified
          : resolveUserPhoneVerified({ role, authProvider }),
      name: payload.name,
      role,
      authProvider,
      emailVerified: Boolean(payload.emailVerified),
      keepSignedIn: payload.keepSignedIn !== false,
    };
  } catch {
    return null;
  }
}

export async function signTechPinGateToken(user: {
  id: string | null;
  email: string | null;
  name: string | null;
}): Promise<string> {
  return new SignJWT({
    techUserId: user.id,
    techEmail: user.email,
    techName: user.name,
    purpose: 'TECH_PIN_GATE',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('20m')
    .sign(getJwtSecret());
}

export async function verifyTechPinGateToken(
  token: string
): Promise<TechPinGatePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.purpose !== 'TECH_PIN_GATE') {
      return null;
    }
    return {
      techUserId: typeof payload.techUserId === 'string' ? payload.techUserId : null,
      techEmail: typeof payload.techEmail === 'string' ? payload.techEmail : null,
      techName: typeof payload.techName === 'string' ? payload.techName : null,
      purpose: 'TECH_PIN_GATE',
    };
  } catch {
    return null;
  }
}

export async function signMasterPinGateToken(masterUserId: string): Promise<string> {
  return new SignJWT({
    masterUserId,
    purpose: 'MASTER_PIN_GATE',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('20m')
    .sign(getJwtSecret());
}

export async function verifyMasterPinGateToken(
  token: string
): Promise<MasterPinGatePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      payload.purpose !== 'MASTER_PIN_GATE' ||
      typeof payload.masterUserId !== 'string'
    ) {
      return null;
    }
    return {
      masterUserId: payload.masterUserId,
      purpose: 'MASTER_PIN_GATE',
    };
  } catch {
    return null;
  }
}

/**
 * Obtiene la sesión actual y verifica contra Firestore que la cuenta exista y esté activa.
 */
export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  try {
    const repo = await getRepository();
    const dbUser = await repo.findUserById(session.userId);
    if (!dbUser || dbUser.isActive === false) {
      return null;
    }
    const emailVerified =
      dbUser.role === 'ADMIN' ||
      isAutoVerifiedAuthProvider(dbUser.authProvider) ||
      (dbUser.role === 'TECHNICIAN'
        ? dbUser.emailVerified !== false
        : Boolean(dbUser.emailVerified));

    return {
      userId: dbUser.id,
      email: dbUser.email || '',
      phone: dbUser.phone,
      phoneVerified: resolveUserPhoneVerified(dbUser),
      name: dbUser.name,
      role: dbUser.role,
      authProvider: normalizeAuthProvider(dbUser.authProvider),
      emailVerified,
      keepSignedIn: session.keepSignedIn,
    };
  } catch {
    return null;
  }
}

export function isMasterAdminRole(role?: UserRole | null): boolean {
  return role === 'MASTER_ADMIN';
}

export function isVerifiedMasterSession(session: SessionPayload | null): boolean {
  return Boolean(session && session.role === 'MASTER_ADMIN' && session.emailVerified);
}

export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'TECHNICIAN' || role === 'MASTER_ADMIN' || role === 'ADMIN';
}

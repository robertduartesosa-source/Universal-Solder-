import crypto from 'crypto';

export const DEFERRED_REG_COOKIE_NAME = 'snapfix_deferred_reg';
export const MAX_EMAIL_PIN_ATTEMPTS = 5;
export const EMAIL_PIN_TTL_SECONDS = 60 * 15; // 15 minutos

export interface DeferredAccountPayload {
  role: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  email: string;
  name: string;
  password: string;
  phone?: string;
  specialty?: string;
  pinHash?: string;
  techProfileId?: string;
  masterUserId?: string;
  keepSignedIn?: boolean;
  mode?: 'register' | 'verify_existing';
  existingUserId?: string;
  verificationCodeHash: string;
  verificationCodeExp: number;
  verificationAttempts: number;
  exp: number;
}

function getEncryptionKey(): Buffer {
  const secret =
    process.env.AUTH_JWT_SECRET?.trim() || 'snapfix-dev-secret-change-in-production-2026';
  return crypto.createHash('sha256').update(secret).digest();
}

export function generateSixDigitVerificationPin(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashEmailVerificationPin(email: string, pin: string): string {
  const normalized = `${email.trim().toLowerCase()}:${pin.trim()}`;
  return crypto
    .createHmac('sha256', getEncryptionKey())
    .update(normalized)
    .digest('hex');
}

export function verifyEmailVerificationPin(
  email: string,
  pin: string,
  expectedHash: string
): boolean {
  const cleaned = pin.replace(/\D/g, '');
  if (cleaned.length !== 6 || !expectedHash) return false;
  const candidateHash = hashEmailVerificationPin(email, cleaned);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptDeferredAccount(
  input: Omit<DeferredAccountPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24
): string {
  const payload: DeferredAccountPayload = {
    ...input,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    verificationAttempts: input.verificationAttempts ?? 0,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptDeferredAccount(token: string): DeferredAccountPayload | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    );
    const parsed = JSON.parse(decrypted) as Partial<DeferredAccountPayload>;
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.password !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.verificationCodeHash !== 'string' ||
      typeof parsed.verificationCodeExp !== 'number' ||
      (parsed.role !== 'CLIENT' &&
        parsed.role !== 'TECHNICIAN' &&
        parsed.role !== 'MASTER_ADMIN')
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      role: parsed.role,
      email: parsed.email.trim().toLowerCase(),
      name: parsed.name.trim(),
      password: parsed.password,
      phone: typeof parsed.phone === 'string' ? parsed.phone : undefined,
      specialty: typeof parsed.specialty === 'string' ? parsed.specialty : undefined,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : undefined,
      techProfileId:
        typeof parsed.techProfileId === 'string' ? parsed.techProfileId : undefined,
      masterUserId:
        typeof parsed.masterUserId === 'string' ? parsed.masterUserId : undefined,
      keepSignedIn:
        typeof parsed.keepSignedIn === 'boolean' ? parsed.keepSignedIn : true,
      mode: parsed.mode === 'verify_existing' ? 'verify_existing' : 'register',
      existingUserId:
        typeof parsed.existingUserId === 'string' ? parsed.existingUserId : undefined,
      verificationCodeHash: parsed.verificationCodeHash,
      verificationCodeExp: parsed.verificationCodeExp,
      verificationAttempts:
        typeof parsed.verificationAttempts === 'number'
          ? parsed.verificationAttempts
          : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function resolveAuthorizedOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');

  const rawOrigin = request.headers.get('origin') || new URL(request.url).origin;
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.hostname === '127.0.0.1') {
      return `${parsed.protocol}//localhost${parsed.port ? `:${parsed.port}` : ''}`;
    }
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname.endsWith('.firebaseapp.com') ||
      parsed.hostname.endsWith('.web.app')
    ) {
      return parsed.origin;
    }
  } catch {
    // Fallback
  }
  return 'http://localhost:3000';
}

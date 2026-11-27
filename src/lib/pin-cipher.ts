import crypto from 'crypto';

function getPinCipherKey(): Buffer {
  const secret =
    process.env.AUTH_JWT_SECRET?.trim() || 'snapfix-dev-secret-change-in-production-2026';
  return crypto.createHash('sha256').update(`pin-vault:${secret}`).digest();
}

/**
 * Cifra un PIN de 6 dígitos con AES-256-GCM para almacenarlo de forma segura
 * y permitir su consulta exclusiva desde el Portal Admin Máster verificado.
 */
export function encryptPin(pin: string): string {
  const cleaned = pin.trim();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPinCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(cleaned, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptPin(token?: string | null): string | null {
  if (!token) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getPinCipherKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    );
    return /^\d{6}$/.test(decrypted) ? decrypted : null;
  } catch {
    return null;
  }
}

/**
 * Cifra un secreto general (ej. contraseña de aplicación SMTP) con AES-256-GCM.
 */
export function encryptSecret(plainText: string): string {
  const cleaned = plainText.trim();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPinCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(cleaned, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptSecret(token?: string | null): string | null {
  if (!token) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getPinCipherKey(), iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

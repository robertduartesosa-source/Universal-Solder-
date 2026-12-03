/**
 * Normaliza números telefónicos a una clave canónica de dígitos para detectar
 * duplicados independientemente de guiones, espacios, paréntesis o prefijo +1.
 */
export function normalizePhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidOptionalPhone(phone?: string | null): boolean {
  if (!phone || !phone.trim()) return true;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidRequiredPhone(phone?: string | null): boolean {
  if (!phone || !phone.trim()) return false;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

const SFX_EXACT_REGEX = /^SFX-\d{4}-\d{5}$/;
const WAR_EXACT_REGEX = /^WAR-\d{4}-\d{5}$/;
const KEY_FUZZY_REGEX = /^(SFX|WAR)['’`\-_–—/¡?]?(\d{4})['’`\-_–—/¡?]?(\d{5})$/;
const KEY_EMBEDDED_REGEX = /(SFX|WAR)['’`\-_–—/¡?]?(\d{4})['’`\-_–—/¡?]?(\d{5})/gi;

function secureRandomInt(minInclusive: number, maxExclusive: number): number {
  const span = maxExclusive - minInclusive;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return minInclusive + (arr[0] % span);
  }
  return minInclusive + Math.floor(Math.random() * span);
}

/**
 * Genera el Número de Orden Único y Llave Principal del sistema SnapFix.
 * Formato estándar Code 128: SFX-YYYY-NNNNN (ej. SFX-2026-61582)
 */
export function generateOrderNumber(): string {
  const year = new Date().getFullYear();
  const randomDigits = secureRandomInt(10000, 100000);
  return `SFX-${year}-${randomDigits}`;
}

/**
 * Genera el Código de Barras de Garantía independiente vinculado a la orden.
 * Formato estándar Code 128: WAR-YYYY-NNNNN (ej. WAR-2026-61582)
 */
export function generateWarrantyCode(orderNumber: string): string {
  const normalized = normalizeOrderKey(orderNumber);
  if (SFX_EXACT_REGEX.test(normalized)) {
    return normalized.replace(/^SFX-/, 'WAR-');
  }
  const year = new Date().getFullYear();
  const randomDigits = secureRandomInt(10000, 100000);
  return `WAR-${year}-${randomDigits}`;
}

/**
 * Genera el Número de Recibo de Pago vinculado a la orden.
 * Formato: RCP-YYYY-NNNNN
 */
export function generateReceiptNumber(orderNumber: string): string {
  const normalized = normalizeOrderKey(orderNumber);
  if (SFX_EXACT_REGEX.test(normalized)) {
    return normalized.replace(/^SFX-/, 'RCP-');
  }
  const year = new Date().getFullYear();
  const randomDigits = secureRandomInt(10000, 100000);
  return `RCP-${year}-${randomDigits}`;
}

/**
 * Normaliza entradas de lectores láser 2D USB/Bluetooth, cámara o escritura manual.
 * Soporta tanto llaves de orden (SFX-YYYY-NNNNN) como códigos de garantía (WAR-YYYY-NNNNN),
 * corrigiendo sustituciones de guión en teclados en español (ej. WAR'2026'61582 -> WAR-2026-61582).
 */
export function normalizeOrderKey(rawInput: string): string {
  const trimmed = rawInput.trim().toUpperCase().replace(/\s+/g, '');
  if (!trimmed) return '';

  const exactFuzzy = trimmed.match(KEY_FUZZY_REGEX);
  if (exactFuzzy) {
    return `${exactFuzzy[1]}-${exactFuzzy[2]}-${exactFuzzy[3]}`;
  }

  // Si se escanearon dos códigos seguidos sin limpiar, toma el último SFX/WAR válido
  let lastMatch: RegExpExecArray | null = null;
  let current: RegExpExecArray | null;
  KEY_EMBEDDED_REGEX.lastIndex = 0;
  while ((current = KEY_EMBEDDED_REGEX.exec(trimmed)) !== null) {
    lastMatch = current;
  }
  if (lastMatch && trimmed.length >= 20) {
    return `${lastMatch[1]}-${lastMatch[2]}-${lastMatch[3]}`;
  }

  return trimmed;
}

/**
 * Indica si un código normalizado cumple el formato maestro SFX-YYYY-NNNNN o WAR-YYYY-NNNNN.
 */
export function isCanonicalOrderKey(rawInput: string): boolean {
  const normalized = normalizeOrderKey(rawInput);
  return SFX_EXACT_REGEX.test(normalized) || WAR_EXACT_REGEX.test(normalized);
}

/**
 * Indica si un código escaneado corresponde específicamente a un código de barras de garantía (WAR-YYYY-NNNNN).
 */
export function isWarrantyKey(rawInput: string): boolean {
  return WAR_EXACT_REGEX.test(normalizeOrderKey(rawInput));
}

/**
 * Genera un número de rastreo UPS válido en formato 1Z + cuenta (6) + servicio (2) + paquete (7) + dígito verificador.
 */
export function generateUpsTrackingNumber(orderNumber: string): string {
  const account = (
    (typeof process !== 'undefined' ? process.env.UPS_ACCOUNT_NUMBER : undefined) || '999AA1'
  )
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
    .padEnd(6, '9');

  const serviceCode = '03'; // UPS Ground
  const numericSeed = orderNumber.replace(/\D/g, '').slice(-5).padStart(5, '0');
  const randomSuffix = String(secureRandomInt(10, 100));
  const payload = `${account}${serviceCode}${numericSeed}${randomSuffix}`;

  const checkDigit = calculateUpsCheckDigit(payload);
  return `1Z${payload}${checkDigit}`;
}

function calculateUpsCheckDigit(payload: string): number {
  let oddSum = 0;
  let evenSum = 0;

  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload[i];
    const value = /[0-9]/.test(ch)
      ? Number(ch)
      : ((ch.charCodeAt(0) - 63) % 10 + 10) % 10;

    if ((i + 1) % 2 === 1) {
      oddSum += value;
    } else {
      evenSum += value;
    }
  }

  const total = oddSum + evenSum * 2;
  const remainder = total % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

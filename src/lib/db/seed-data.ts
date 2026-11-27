import bcrypt from 'bcryptjs';
import type { RepairOrder } from '@/types/snapfix';
import type { StoredUser } from './index';

export const DEFAULT_MASTER_ADMIN_PIN = '190218';
export const DEFAULT_DEMO_TECH_PIN = '246810';

/**
 * Inicialización limpia de producción:
 * - NO crea órdenes ficticias ni de prueba.
 * - NO crea clientes ni técnicos ficticios.
 * - Solo crea el espacio base sin configurar del Admin Máster (requiere registro
 *   real con correo verificado antes de poder iniciar sesión).
 */
export function buildSeedData(): { users: StoredUser[]; orders: RepairOrder[] } {
  const now = new Date().toISOString();
  const masterAdminPinHash = bcrypt.hashSync(DEFAULT_MASTER_ADMIN_PIN, 10);

  const masterAdminUser: StoredUser = {
    id: 'usr_master_admin',
    email: '',
    name: 'Admin Máster',
    role: 'MASTER_ADMIN',
    authProvider: 'email',
    specialty: 'Control Maestro y Gestión de Taller',
    pinHash: masterAdminPinHash,
    isActive: true,
    emailVerified: false,
    masterConfigured: false,
    pinLastUpdatedAt: now,
    createdAt: now,
  };

  return {
    users: [masterAdminUser],
    orders: [],
  };
}

/**
 * Elimina recursivamente claves con valor `undefined` para evitar rechazos de Firestore.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

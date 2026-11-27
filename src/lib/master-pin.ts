import bcrypt from 'bcryptjs';
import { getRepository } from '@/lib/db';

/**
 * Valida el PIN único de 6 dígitos del Admin Máster contra el hash almacenado.
 */
export async function verifyMasterAdminPin(pin: string): Promise<{
  valid: boolean;
  masterId?: string;
  masterName?: string;
}> {
  const cleaned = pin.trim();
  if (!/^\d{6}$/.test(cleaned)) {
    return { valid: false };
  }

  const repo = await getRepository();
  const masters = await repo.listUsersByRoles(['MASTER_ADMIN']);
  for (const master of masters) {
    if (master.isActive === false || !master.pinHash) continue;
    if (await bcrypt.compare(cleaned, master.pinHash)) {
      return {
        valid: true,
        masterId: master.id,
        masterName: master.name,
      };
    }
  }
  return { valid: false };
}

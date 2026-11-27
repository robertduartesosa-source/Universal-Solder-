import crypto from 'crypto';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getActiveDbStatus, getRepository, type StoredUser } from '@/lib/db';
import { isFirebaseAdminConfigured } from '@/lib/firebase-admin';
import { decryptPin, encryptPin } from '@/lib/pin-cipher';
import { isValidOptionalPhone } from '@/lib/phone';
import type { UserProfile } from '@/types/snapfix';

const createTechnicianSchema = z.object({
  name: z.string().min(2, 'Ingresa el nombre del técnico'),
  phone: z.string().optional(),
  specialty: z.string().optional(),
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El PIN debe tener exactamente 6 dígitos numéricos.')
    .optional(),
});

function sanitizeUser(user: StoredUser): UserProfile {
  const { passwordHash: _p, pinHash: _pin, pinEncrypted: _pinEnc, ...safe } = user;
  void _p;
  void _pin;
  void _pinEnc;
  return safe;
}

function sanitizeTechnicianForMaster(
  user: StoredUser
): UserProfile & { assignedPin: string | null; hasPersonalPin: boolean } {
  const safe = sanitizeUser(user);
  return {
    ...safe,
    assignedPin: decryptPin(user.pinEncrypted),
    hasPersonalPin: Boolean(user.pinHash),
  };
}

async function isPinTaken(
  pin: string,
  staffUsers: StoredUser[],
  workshopPinHash?: string,
  excludeUserId?: string
): Promise<boolean> {
  if (workshopPinHash && (await bcrypt.compare(pin, workshopPinHash))) {
    return true;
  }
  for (const user of staffUsers) {
    if (excludeUserId && user.id === excludeUserId) continue;
    if (!user.pinHash) continue;
    if (await bcrypt.compare(pin, user.pinHash)) {
      return true;
    }
  }
  return false;
}

async function generateUniqueSixDigitPin(
  staffUsers: StoredUser[],
  workshopPinHash?: string
): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    if (!(await isPinTaken(candidate, staffUsers, workshopPinHash))) {
      return candidate;
    }
  }
  throw new Error('No se pudo generar un PIN único de 6 dígitos.');
}

export async function GET() {
  try {
    const session = await getCurrentSession();
    if (!isVerifiedMasterSession(session)) {
      return NextResponse.json(
        { error: 'Acceso exclusivo para el Admin Máster con correo verificado.' },
        { status: 403 }
      );
    }

    const repo = await getRepository();
    const [allUsers, workshopTechPinEncrypted] = await Promise.all([
      repo.listUsersByRoles(['MASTER_ADMIN', 'TECHNICIAN', 'CLIENT']),
      repo.getWorkshopTechPinEncrypted(),
    ]);
    const masterAdmin = allUsers.find((u) => u.role === 'MASTER_ADMIN') ?? null;
    const technicians = allUsers
      .filter((u) => u.role === 'TECHNICIAN')
      .map(sanitizeTechnicianForMaster);
    const clients = allUsers.filter((u) => u.role === 'CLIENT').map(sanitizeUser);

    return NextResponse.json({
      masterAdmin: masterAdmin ? sanitizeUser(masterAdmin) : null,
      workshopTechPin: decryptPin(workshopTechPinEncrypted),
      technicians,
      clients,
      firebaseAdminConfigured: isFirebaseAdminConfigured(),
      dbStatus: getActiveDbStatus(),
    });
  } catch (error) {
    console.error('[GET /api/master-admin/technicians]', error);
    return NextResponse.json(
      { error: 'Error al consultar la lista de técnicos.' },
      { status: 500 }
    );
  }
}

/**
 * Alta de nuevo Técnico desde el Admin Máster SIN campo de correo.
 * Genera su perfil de taller con su PIN personal de 6 dígitos (sin crear cuenta en Auth todavía).
 * Cuando el técnico ingrese con su PIN, cree su usuario y verifique su correo,
 * su correo y credenciales quedarán vinculados automáticamente a este perfil.
 */
export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!isVerifiedMasterSession(session)) {
      return NextResponse.json(
        { error: 'Solo el Admin Máster verificado puede dar de alta técnicos.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createTechnicianSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Datos inválidos.' },
        { status: 400 }
      );
    }

    if (!isValidOptionalPhone(parsed.data.phone)) {
      return NextResponse.json(
        { error: 'Ingresa un número de teléfono válido (entre 7 y 15 dígitos).' },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    if (parsed.data.phone?.trim()) {
      const existingByPhone = await repo.findUserByPhoneAndRole(
        parsed.data.phone,
        'TECHNICIAN'
      );
      if (existingByPhone) {
        return NextResponse.json(
          { error: 'Ya existe un técnico registrado con este número de teléfono.' },
          { status: 409 }
        );
      }
    }

    const [staffUsers, workshopPinHash] = await Promise.all([
      repo.listUsersByRoles(['MASTER_ADMIN', 'TECHNICIAN']),
      repo.getWorkshopTechPinHash(),
    ]);

    let assignedPin = parsed.data.pin;
    if (assignedPin) {
      if (await isPinTaken(assignedPin, staffUsers, workshopPinHash)) {
        return NextResponse.json(
          {
            error:
              'Ese PIN de 6 dígitos ya está asignado al Admin Máster, al taller o a otro técnico. Elige otro.',
          },
          { status: 409 }
        );
      }
    } else {
      assignedPin = await generateUniqueSixDigitPin(staffUsers, workshopPinHash);
    }

    const pinHash = await bcrypt.hash(assignedPin, 10);
    const pinEncrypted = encryptPin(assignedPin);

    // Se crea únicamente el perfil de PIN del técnico (sin correo ni registro en Firebase Auth todavía).
    const created = await repo.createUser({
      name: parsed.data.name.trim(),
      email: '',
      phone: parsed.data.phone?.trim() || undefined,
      specialty: parsed.data.specialty?.trim() || 'Reparación Electrónica General',
      role: 'TECHNICIAN',
      pinHash,
      pinEncrypted,
      isActive: true,
      emailVerified: false,
      authProvider: 'email',
    });

    return NextResponse.json(
      {
        technician: sanitizeTechnicianForMaster(created),
        assignedPin,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/master-admin/technicians]', error);
    return NextResponse.json(
      { error: 'No se pudo dar de alta al técnico.' },
      { status: 500 }
    );
  }
}

import crypto from 'crypto';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository, type StoredUser } from '@/lib/db';
import { encryptPin } from '@/lib/pin-cipher';

const changePinSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('MASTER_ADMIN'),
    currentPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'El PIN actual debe tener 6 dígitos.'),
    newPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'El nuevo PIN debe tener exactamente 6 dígitos.'),
  }),
  z.object({
    target: z.literal('WORKSHOP_TECH'),
    newPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'El PIN de técnicos debe tener exactamente 6 dígitos.'),
  }),
  z.object({
    target: z.literal('TECHNICIAN'),
    technicianId: z.string().min(1),
    newPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'El nuevo PIN debe tener exactamente 6 dígitos.')
      .optional(),
    autoGenerate: z.boolean().optional(),
  }),
]);

async function isPinUsedByAnother(
  pin: string,
  staffUsers: StoredUser[],
  excludeUserId?: string
): Promise<boolean> {
  for (const user of staffUsers) {
    if (excludeUserId && user.id === excludeUserId) continue;
    if (!user.pinHash) continue;
    if (await bcrypt.compare(pin, user.pinHash)) {
      return true;
    }
  }
  return false;
}

export async function PATCH(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        { error: 'Solo el Admin Máster verificado puede cambiar PINs de inicio de sesión.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = changePinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Datos inválidos para cambio de PIN.' },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const [staffUsers, workshopPinHash] = await Promise.all([
      repo.listUsersByRoles(['MASTER_ADMIN', 'TECHNICIAN']),
      repo.getWorkshopTechPinHash(),
    ]);
    const now = new Date().toISOString();

    if (parsed.data.target === 'MASTER_ADMIN') {
      const master =
        staffUsers.find((u) => u.id === session.userId) ??
        staffUsers.find((u) => u.role === 'MASTER_ADMIN');

      if (!master || !master.pinHash) {
        return NextResponse.json(
          { error: 'No se encontró el perfil del Admin Máster.' },
          { status: 404 }
        );
      }

      const validCurrent = await bcrypt.compare(parsed.data.currentPin, master.pinHash);
      if (!validCurrent) {
        return NextResponse.json(
          { error: 'El PIN actual del Admin Máster no coincide.' },
          { status: 401 }
        );
      }

      if (
        (await isPinUsedByAnother(parsed.data.newPin, staffUsers, master.id)) ||
        (await bcrypt.compare(parsed.data.newPin, workshopPinHash))
      ) {
        return NextResponse.json(
          {
            error:
              'Ese PIN ya está asignado a los técnicos. Elige un PIN exclusivo para el Admin Máster.',
          },
          { status: 409 }
        );
      }

      const newPinHash = await bcrypt.hash(parsed.data.newPin, 10);
      await repo.updateUser(master.id, {
        pinHash: newPinHash,
        pinLastUpdatedAt: now,
      });

      return NextResponse.json({
        ok: true,
        target: 'MASTER_ADMIN',
        pinLastUpdatedAt: now,
        message: 'PIN del Admin Máster actualizado correctamente.',
      });
    }

    if (parsed.data.target === 'WORKSHOP_TECH') {
      const masters = staffUsers.filter((u) => u.role === 'MASTER_ADMIN');
      for (const m of masters) {
        if (m.pinHash && (await bcrypt.compare(parsed.data.newPin, m.pinHash))) {
          return NextResponse.json(
            {
              error:
                'El PIN general de técnicos no puede coincidir con el PIN del Admin Máster.',
            },
            { status: 409 }
          );
        }
      }

      const newPinHash = await bcrypt.hash(parsed.data.newPin, 10);
      await repo.setWorkshopTechPinHash(newPinHash, encryptPin(parsed.data.newPin));

      return NextResponse.json({
        ok: true,
        target: 'WORKSHOP_TECH',
        assignedPin: parsed.data.newPin,
        message: 'PIN de acceso general de Técnicos actualizado correctamente.',
      });
    }

    // Cambio de PIN para un Técnico específico
    const techPayload = parsed.data;
    const tech = staffUsers.find(
      (u) => u.id === techPayload.technicianId && u.role === 'TECHNICIAN'
    );
    if (!tech) {
      return NextResponse.json({ error: 'Técnico no encontrado.' }, { status: 404 });
    }

    let nextPin = techPayload.newPin;
    if (!nextPin || techPayload.autoGenerate) {
      for (let i = 0; i < 25; i += 1) {
        const candidate = String(crypto.randomInt(100000, 1000000));
        const usedByMasterOrTech = await isPinUsedByAnother(candidate, staffUsers, tech.id);
        const usedByWorkshop = await bcrypt.compare(candidate, workshopPinHash);
        if (!usedByMasterOrTech && !usedByWorkshop) {
          nextPin = candidate;
          break;
        }
      }
    }

    if (!nextPin) {
      return NextResponse.json(
        { error: 'Indica un PIN de 6 dígitos o usa generación automática.' },
        { status: 400 }
      );
    }

    if (await isPinUsedByAnother(nextPin, staffUsers, tech.id)) {
      return NextResponse.json(
        {
          error:
            'Ese PIN de 6 dígitos ya está en uso por el Admin Máster u otro técnico. Elige otro.',
        },
        { status: 409 }
      );
    }

    const newPinHash = await bcrypt.hash(nextPin, 10);
    await repo.updateUser(tech.id, {
      pinHash: newPinHash,
      pinEncrypted: encryptPin(nextPin),
      pinLastUpdatedAt: now,
    });

    return NextResponse.json({
      ok: true,
      target: 'TECHNICIAN',
      technicianId: tech.id,
      technicianName: tech.name,
      assignedPin: nextPin,
      pinLastUpdatedAt: now,
      message: `PIN de ${tech.name} actualizado correctamente.`,
    });
  } catch (error) {
    console.error('[PATCH /api/master-admin/pin]', error);
    return NextResponse.json(
      { error: 'No se pudo actualizar el PIN. Intenta nuevamente.' },
      { status: 500 }
    );
  }
}

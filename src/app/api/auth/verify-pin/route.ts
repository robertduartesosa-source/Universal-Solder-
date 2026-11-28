import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getRepository } from '@/lib/db';
import {
  signMasterPinGateToken,
  signTechPinGateToken,
} from '@/lib/auth';
import { findPendingTechByPin } from '@/lib/firebase-admin';

const pinSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El PIN debe contener exactamente 6 dígitos numéricos.'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = pinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'PIN inválido.' },
        { status: 400 }
      );
    }

    const { pin } = parsed.data;
    const repo = await getRepository();
    const [staffUsers, workshopPinHash] = await Promise.all([
      repo.listUsersByRoles(['MASTER_ADMIN', 'TECHNICIAN']),
      repo.getWorkshopTechPinHash(),
    ]);

    // 1. Verificar PIN de Admin Máster -> NO inicia sesión directo; exige login único + correo verificado
    const masterUsers = staffUsers.filter((u) => u.role === 'MASTER_ADMIN');
    for (const master of masterUsers) {
      if (master.isActive === false || !master.pinHash) continue;
      if (await bcrypt.compare(pin, master.pinHash)) {
        const masterPinToken = await signMasterPinGateToken(master.id);
        const masterConfigured = Boolean(
          master.masterConfigured &&
            master.email &&
            master.email.toLowerCase() !== 'admin@snapfix.io'
        );

        return NextResponse.json({
          kind: 'MASTER_ADMIN',
          masterPinToken,
          masterConfigured,
          masterName: master.name,
        });
      }
    }

    // 2. Verificar PIN general de acceso para Técnicos (permite Iniciar Sesión o Crear Cuenta de Técnico)
    if (workshopPinHash && (await bcrypt.compare(pin, workshopPinHash))) {
      const pinToken = await signTechPinGateToken({
        id: null,
        email: null,
        name: null,
      });

      return NextResponse.json({
        kind: 'TECHNICIAN',
        pinToken,
        technician: null,
      });
    }

    // 3. Verificar PIN personal individual asignado a un técnico específico
    const techUsers = staffUsers.filter((u) => u.role === 'TECHNICIAN');
    for (const tech of techUsers) {
      if (!tech.pinHash) continue;
      if (await bcrypt.compare(pin, tech.pinHash)) {
        if (tech.isActive === false) {
          return NextResponse.json(
            {
              error:
                'Tu cuenta de técnico se encuentra suspendida. Contacta al Admin Máster.',
            },
            { status: 403 }
          );
        }

        const hasAccount = Boolean(
          (tech.email && tech.email.trim()) ||
            (tech.phone && tech.phone.trim()) ||
            tech.firebaseUid
        );
        const pinToken = await signTechPinGateToken({
          id: tech.id,
          email: hasAccount ? tech.email : null,
          name: tech.name,
        });

        return NextResponse.json({
          kind: 'TECHNICIAN',
          pinToken,
          technician: {
            id: tech.id,
            name: tech.name,
            email: tech.email || '',
            phone: tech.phone,
            specialty: tech.specialty,
            hasAccount,
          },
        });
      }
    }

    // 4. Verificar PIN personal de un técnico invitado que aún no ha terminado su verificación de correo
    const pendingTech = await findPendingTechByPin(pin);
    if (pendingTech) {
      const pinToken = await signTechPinGateToken({
        id: pendingTech.uid,
        email: pendingTech.email,
        name: pendingTech.name,
      });

      return NextResponse.json({
        kind: 'TECHNICIAN',
        pinToken,
        technician: {
          id: pendingTech.uid,
          name: pendingTech.name,
          email: pendingTech.email,
          specialty: pendingTech.specialty,
        },
      });
    }

    return NextResponse.json(
      { error: 'PIN de 6 dígitos incorrecto. Solicita tu PIN al Admin Máster.' },
      { status: 401 }
    );
  } catch (error) {
    console.error('[POST /api/auth/verify-pin]', error);
    return NextResponse.json(
      { error: 'Error al validar el PIN de seguridad.' },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository } from '@/lib/db';
import { verifyMasterPinGateToken } from '@/lib/auth';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendVerificationPinEmail } from '@/lib/maintenance-mailer';
import {
  DEFERRED_REG_COOKIE_NAME,
  EMAIL_PIN_TTL_SECONDS,
  encryptDeferredAccount,
  generateSixDigitVerificationPin,
  hashEmailVerificationPin,
} from '@/lib/pending-registration';

const masterSetupSchema = z.object({
  masterPinToken: z.string().min(10),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  keepSignedIn: z.boolean().optional(),
  locale: z.enum(['es', 'en']).optional(),
});

/**
 * Configuración inicial única del correo principal y contraseña del Admin Máster
 * mediante PIN de verificación de 6 dígitos por correo (sin enlaces).
 */
export async function POST(request: Request) {
  const headerLocale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = masterSetupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            headerLocale,
            'Ingresa nombre, correo válido y contraseña de al menos 6 caracteres.',
            'Enter a name, valid email, and password of at least 6 characters.'
          ),
        },
        { status: 400 }
      );
    }

    const locale = parsed.data.locale || headerLocale;
    const gate = await verifyMasterPinGateToken(parsed.data.masterPinToken);
    if (!gate) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'La autorización del PIN expiró. Ingresa tu PIN maestro nuevamente.',
            'Master PIN authorization expired. Enter your master PIN again.'
          ),
        },
        { status: 401 }
      );
    }

    const repo = await getRepository();
    const [master, marketingConfig, workshopAddress] = await Promise.all([
      repo.findUserById(gate.masterUserId),
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);

    if (!master || master.role !== 'MASTER_ADMIN') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Perfil de Admin Máster no encontrado.',
            'Master Admin profile not found.'
          ),
        },
        { status: 404 }
      );
    }

    if (
      master.masterConfigured &&
      master.email &&
      master.email.toLowerCase() !== 'admin@snapfix.io'
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El Admin Máster ya tiene su correo principal configurado. Inicia sesión con tus credenciales.',
            'Master Admin already has a primary email configured. Sign in with your credentials.'
          ),
        },
        { status: 409 }
      );
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const existingOtherMaster = await repo.findUserByEmailAndRole(
      normalizedEmail,
      'MASTER_ADMIN'
    );
    if (existingOtherMaster && existingOtherMaster.id !== master.id) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ese correo ya está en uso por otro Admin Máster.',
            'That email is already used by another Master Admin.'
          ),
        },
        { status: 409 }
      );
    }

    const verificationPin = generateSixDigitVerificationPin();
    const mail = await sendVerificationPinEmail({
      toEmail: normalizedEmail,
      recipientName: parsed.data.name.trim(),
      pin: verificationPin,
      role: 'MASTER_ADMIN',
      marketingConfig,
      workshopAddress,
      locale,
    });

    if (!mail.sent) {
      return NextResponse.json(
        {
          error:
            mail.errorMessage ||
            st(
              locale,
              'No se pudo enviar el PIN de verificación al correo.',
              'Could not send the verification PIN email.'
            ),
        },
        { status: 500 }
      );
    }

    const regToken = encryptDeferredAccount({
      role: 'MASTER_ADMIN',
      mode: 'register',
      masterUserId: master.id,
      name: parsed.data.name.trim(),
      email: normalizedEmail,
      password: parsed.data.password,
      keepSignedIn: parsed.data.keepSignedIn !== false,
      verificationCodeHash: hashEmailVerificationPin(normalizedEmail, verificationPin),
      verificationCodeExp: Math.floor(Date.now() / 1000) + EMAIL_PIN_TTL_SECONDS,
      verificationAttempts: 0,
    });

    const response = NextResponse.json(
      {
        pendingEmail: normalizedEmail,
        requiresEmailVerification: true,
        verificationMethod: 'PIN',
      },
      { status: 202 }
    );
    response.cookies.set(DEFERRED_REG_COOKIE_NAME, regToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24,
    });
    return response;
  } catch (error) {
    console.error('[POST /api/auth/master-setup]', error);
    return NextResponse.json(
      {
        error: st(
          headerLocale,
          'Error al configurar el Admin Máster.',
          'Failed to configure Master Admin.'
        ),
      },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository } from '@/lib/db';
import { verifyTechPinGateToken } from '@/lib/auth';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendVerificationPinEmail } from '@/lib/maintenance-mailer';
import { isValidOptionalPhone } from '@/lib/phone';
import {
  DEFERRED_REG_COOKIE_NAME,
  EMAIL_PIN_TTL_SECONDS,
  encryptDeferredAccount,
  generateSixDigitVerificationPin,
  hashEmailVerificationPin,
} from '@/lib/pending-registration';

const registerTechSchema = z.object({
  pinToken: z.string().min(10),
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  specialty: z.string().optional(),
  password: z.string().min(6),
  keepSignedIn: z.boolean().optional(),
  locale: z.enum(['es', 'en']).optional(),
});

/**
 * Registro de nuevos Técnicos — SOLO accesible tras validar el PIN de acceso de 6 dígitos.
 * - Envía un PIN de verificación de correo de 6 dígitos (sin enlaces).
 * - NO crea ni vincula la cuenta en Firebase Auth ni Firestore hasta ingresar el PIN enviado al correo.
 */
export async function POST(request: Request) {
  const headerLocale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = registerTechSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            headerLocale,
            'Completa los datos de técnico con un correo válido y contraseña de al menos 6 caracteres.',
            'Complete all technician fields with a valid email and a password of at least 6 characters.'
          ),
        },
        { status: 400 }
      );
    }

    const locale = parsed.data.locale || headerLocale;

    if (!isValidOptionalPhone(parsed.data.phone)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa un número de teléfono válido (entre 7 y 15 dígitos).',
            'Enter a valid phone number (7 to 15 digits).'
          ),
        },
        { status: 400 }
      );
    }

    const gate = await verifyTechPinGateToken(parsed.data.pinToken);
    if (!gate) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'La validación del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.',
            'PIN authorization expired. Enter your 6-digit PIN again.'
          ),
        },
        { status: 401 }
      );
    }

    const repo = await getRepository();

    let linkedProfileId: string | undefined;
    if (gate.techUserId) {
      const existingSlot = await repo.findUserById(gate.techUserId);
      if (!existingSlot || existingSlot.role !== 'TECHNICIAN') {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Tu acceso con este PIN fue revocado por el Admin Máster.',
              'Your access with this PIN was revoked by the Master Admin.'
            ),
          },
          { status: 403 }
        );
      }
      if (existingSlot.isActive === false) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Tu cuenta de técnico está suspendida. Contacta al Admin Máster.',
              'Your technician account is suspended. Contact the Master Admin.'
            ),
          },
          { status: 403 }
        );
      }
      if (existingSlot.email && existingSlot.email.trim()) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Este PIN ya tiene un usuario vinculado. Usa la pestaña "Iniciar Sesión".',
              'This PIN already has a linked user. Use the "Sign In" tab.'
            ),
          },
          { status: 409 }
        );
      }
      linkedProfileId = existingSlot.id;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [
      existingTechByEmail,
      existingTechByPhone,
      marketingConfig,
      workshopAddress,
    ] = await Promise.all([
      repo.findUserByEmailAndRole(normalizedEmail, 'TECHNICIAN'),
      parsed.data.phone?.trim()
        ? repo.findUserByPhoneAndRole(parsed.data.phone, 'TECHNICIAN', linkedProfileId)
        : Promise.resolve(null),
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);

    if (existingTechByEmail) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ya existe una cuenta de técnico registrada con este correo. Usa la pestaña "Iniciar Sesión".',
            'A technician account with this email already exists. Use the "Sign In" tab.'
          ),
        },
        { status: 409 }
      );
    }

    if (existingTechByPhone) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ya existe una cuenta de técnico registrada con este número de teléfono.',
            'A technician account with this phone number already exists.'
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
      role: 'TECHNICIAN',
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
              'No se pudo enviar el PIN de verificación al correo del técnico.',
              'Could not send the verification PIN email.'
            ),
        },
        { status: 500 }
      );
    }

    const regToken = encryptDeferredAccount({
      role: 'TECHNICIAN',
      mode: 'register',
      techProfileId: linkedProfileId,
      name: parsed.data.name.trim(),
      email: normalizedEmail,
      phone: parsed.data.phone?.trim() || undefined,
      specialty: parsed.data.specialty?.trim() || 'Reparación Electrónica General',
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
    console.error('[POST /api/auth/register-tech]', error);
    return NextResponse.json(
      {
        error: st(
          headerLocale,
          'No se pudo crear la cuenta de técnico.',
          'Could not create technician account.'
        ),
      },
      { status: 500 }
    );
  }
}

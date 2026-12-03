import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendVerificationPinEmail } from '@/lib/maintenance-mailer';
import { isValidRequiredPhone } from '@/lib/phone';
import {
  DEFERRED_REG_COOKIE_NAME,
  EMAIL_PIN_TTL_SECONDS,
  encryptDeferredAccount,
  generateSixDigitVerificationPin,
  hashEmailVerificationPin,
} from '@/lib/pending-registration';

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(7),
  password: z.string().min(6),
  keepSignedIn: z.boolean().optional(),
  locale: z.enum(['es', 'en']).optional(),
});

/**
 * Registro público EXCLUSIVO para Clientes mediante PIN de verificación de 6 dígitos por correo.
 * - Impide 2 clientes con el mismo correo o el mismo teléfono.
 * - NO crea ninguna cuenta en Firebase Authentication ni en Cloud Firestore hasta que el usuario
 *   ingrese el PIN de 6 dígitos enviado a su correo electrónico (sin enlaces de confirmación).
 */
export async function POST(request: Request) {
  const headerLocale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            headerLocale,
            'Completa nombre, número de teléfono obligatorio, correo válido y contraseña de al menos 6 caracteres.',
            'Enter your name, required phone number, valid email address, and a password of at least 6 characters.'
          ),
        },
        { status: 400 }
      );
    }

    const locale = parsed.data.locale || headerLocale;

    if (!isValidRequiredPhone(parsed.data.phone)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El número de teléfono es obligatorio y debe contener entre 7 y 15 dígitos.',
            'A valid phone number (7 to 15 digits) is required.'
          ),
        },
        { status: 400 }
      );
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const repo = await getRepository();

    const [
      existingClientByEmail,
      existingClientByPhone,
      marketingConfig,
      workshopAddress,
    ] = await Promise.all([
      repo.findUserByEmailAndRole(normalizedEmail, 'CLIENT'),
      parsed.data.phone?.trim()
        ? repo.findUserByPhoneAndRole(parsed.data.phone, 'CLIENT')
        : Promise.resolve(null),
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);

    if (existingClientByEmail) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ya existe una cuenta de cliente registrada con este correo.',
            'A client account with this email already exists.'
          ),
        },
        { status: 409 }
      );
    }

    if (existingClientByPhone) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ya existe una cuenta de cliente registrada con este número de teléfono.',
            'A client account with this phone number already exists.'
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
      role: 'CLIENT',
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
              'No se pudo enviar el PIN de verificación al correo electrónico.',
              'Could not send the verification PIN email.'
            ),
        },
        { status: 500 }
      );
    }

    const regToken = encryptDeferredAccount({
      role: 'CLIENT',
      mode: 'register',
      name: parsed.data.name.trim(),
      email: normalizedEmail,
      phone: parsed.data.phone.trim(),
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
    console.error('[POST /api/auth/register]', error);
    return NextResponse.json(
      {
        error: st(
          headerLocale,
          'No se pudo completar el registro.',
          'Could not complete registration.'
        ),
      },
      { status: 500 }
    );
  }
}

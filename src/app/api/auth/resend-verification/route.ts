import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendVerificationPinEmail } from '@/lib/maintenance-mailer';
import {
  DEFERRED_REG_COOKIE_NAME,
  EMAIL_PIN_TTL_SECONDS,
  decryptDeferredAccount,
  encryptDeferredAccount,
  generateSixDigitVerificationPin,
  hashEmailVerificationPin,
} from '@/lib/pending-registration';

/**
 * Genera y envía un nuevo PIN de verificación de 6 dígitos al correo del usuario
 * (para registros diferidos pendientes o cuentas existentes sin verificar).
 */
export async function POST(request: Request) {
  const headerLocale = getRequestLocale(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      locale?: 'es' | 'en';
      email?: string;
      role?: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
    };
    const locale = body.locale || headerLocale;

    const cookieStore = await cookies();
    const rawReg = cookieStore.get(DEFERRED_REG_COOKIE_NAME)?.value;
    const deferred = rawReg ? decryptDeferredAccount(rawReg) : null;

    const repo = await getRepository();
    const [marketingConfig, workshopAddress] = await Promise.all([
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);

    if (deferred) {
      const freshPin = generateSixDigitVerificationPin();
      const mail = await sendVerificationPinEmail({
        toEmail: deferred.email,
        recipientName: deferred.name,
        pin: freshPin,
        role: deferred.role,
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
                'No se pudo reenviar el PIN de verificación.',
                'Could not resend the verification PIN.'
              ),
          },
          { status: 500 }
        );
      }

      const refreshedToken = encryptDeferredAccount({
        role: deferred.role,
        mode: deferred.mode,
        existingUserId: deferred.existingUserId,
        email: deferred.email,
        name: deferred.name,
        password: deferred.password,
        phone: deferred.phone,
        specialty: deferred.specialty,
        pinHash: deferred.pinHash,
        techProfileId: deferred.techProfileId,
        masterUserId: deferred.masterUserId,
        keepSignedIn: deferred.keepSignedIn !== false,
        verificationCodeHash: hashEmailVerificationPin(deferred.email, freshPin),
        verificationCodeExp: Math.floor(Date.now() / 1000) + EMAIL_PIN_TTL_SECONDS,
        verificationAttempts: 0,
      });

      const response = NextResponse.json({
        sent: true,
        email: deferred.email,
      });
      response.cookies.set(DEFERRED_REG_COOKIE_NAME, refreshedToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      });
      return response;
    }

    // Respaldo para cuentas existentes no verificadas que soliciten PIN de 6 dígitos
    const requestedEmail = body.email?.trim().toLowerCase();
    const requestedRole = body.role || 'CLIENT';
    if (requestedEmail) {
      const existing = await repo.findUserByEmailAndRole(requestedEmail, requestedRole);
      if (existing && !existing.emailVerified) {
        const freshPin = generateSixDigitVerificationPin();
        const mail = await sendVerificationPinEmail({
          toEmail: existing.email,
          recipientName: existing.name,
          pin: freshPin,
          role: requestedRole,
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
                  'No se pudo enviar el PIN de verificación.',
                  'Could not send the verification PIN.'
                ),
            },
            { status: 500 }
          );
        }

        const verifyToken = encryptDeferredAccount({
          role: requestedRole,
          mode: 'verify_existing',
          existingUserId: existing.id,
          email: existing.email,
          name: existing.name,
          password: '',
          verificationCodeHash: hashEmailVerificationPin(existing.email, freshPin),
          verificationCodeExp: Math.floor(Date.now() / 1000) + EMAIL_PIN_TTL_SECONDS,
          verificationAttempts: 0,
        });

        const response = NextResponse.json({
          sent: true,
          email: existing.email,
        });
        response.cookies.set(DEFERRED_REG_COOKIE_NAME, verifyToken, {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 60 * 60 * 24,
        });
        return response;
      }
    }

    return NextResponse.json(
      {
        error: st(
          locale,
          'Tu solicitud de registro expiró. Vuelve al formulario y regístrate nuevamente para recibir un nuevo PIN.',
          'Your registration request expired. Return to the form and sign up again to receive a new PIN.'
        ),
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('[POST /api/auth/resend-verification]', error);
    return NextResponse.json(
      {
        error: st(
          headerLocale,
          'No se pudo reenviar el PIN de verificación.',
          'Could not resend the verification PIN.'
        ),
      },
      { status: 500 }
    );
  }
}

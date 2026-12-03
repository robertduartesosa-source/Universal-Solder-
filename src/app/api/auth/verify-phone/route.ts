import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  getCurrentSession,
  signSessionToken,
} from '@/lib/auth';
import { getRepository, type StoredUser } from '@/lib/db';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import { getRequestLocale, st } from '@/lib/i18n-server';
import type { UserProfile } from '@/types/snapfix';

const verifyPhoneSchema = z.object({
  firebaseIdToken: z.string().min(10),
  keepSignedIn: z.boolean().optional(),
});

function stripSecret(user: StoredUser): UserProfile {
  const { passwordHash: _p, pinHash: _pin, pinEncrypted: _pinEnc, ...safeUser } = user;
  void _p;
  void _pin;
  void _pinEnc;
  return safeUser;
}

/**
 * Vincula y marca como verificado (vía código SMS OTP) el número de teléfono del usuario
 * autenticado actualmente. Obligatorio para clientes antes de usar el portal o aceptar cotizaciones.
 */
export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu sesión expiró. Inicia sesión nuevamente para verificar tu teléfono.',
            'Your session expired. Sign in again to verify your phone number.'
          ),
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = verifyPhoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Token de verificación telefónica inválido.',
            'Invalid phone verification token.'
          ),
        },
        { status: 400 }
      );
    }

    const verifiedFb = await verifyFirebaseIdToken(parsed.data.firebaseIdToken);
    if (!verifiedFb || !verifiedFb.phoneNumber) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No se pudo validar tu código SMS. Solicita un nuevo código e intenta nuevamente.',
            'Could not validate your SMS verification code. Request a new code and try again.'
          ),
        },
        { status: 401 }
      );
    }

    const verifiedPhone = verifiedFb.phoneNumber.trim();
    const repo = await getRepository();

    const existingUser = await repo.findUserById(session.userId);
    if (!existingUser || existingUser.isActive === false) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu cuenta ya no está disponible.',
            'Your account is no longer active.'
          ),
        },
        { status: 403 }
      );
    }

    // Evita que dos clientes distintos verifiquen el mismo número telefónico
    const conflict = await repo.findUserByPhoneAndRole(
      verifiedPhone,
      existingUser.role,
      existingUser.id
    );
    if (conflict) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Este número de teléfono ya está verificado en otra cuenta. Usa tu número personal o inicia sesión con esa cuenta.',
            'This phone number is already verified on another account. Use your own number or sign in to that account.'
          ),
        },
        { status: 409 }
      );
    }

    const updated = await repo.updateUser(existingUser.id, {
      phone: verifiedPhone,
      phoneVerified: true,
      ...(existingUser.authProvider === 'anonymous'
        ? { authProvider: 'phone' as const }
        : {}),
    });

    const safeUser = stripSecret(
      updated ?? {
        ...existingUser,
        phone: verifiedPhone,
        phoneVerified: true,
      }
    );

    const keepSignedIn =
      parsed.data.keepSignedIn !== undefined
        ? parsed.data.keepSignedIn
        : session.keepSignedIn;
    const token = await signSessionToken(safeUser, { keepSignedIn });
    const response = NextResponse.json({
      user: safeUser,
      message: st(
        locale,
        '¡Número de teléfono verificado correctamente!',
        'Phone number verified successfully!'
      ),
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(keepSignedIn)
    );
    return response;
  } catch (error) {
    console.error('[POST /api/auth/verify-phone]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo verificar tu número de teléfono. Intenta nuevamente.',
          'Could not verify your phone number. Please try again.'
        ),
      },
      { status: 500 }
    );
  }
}

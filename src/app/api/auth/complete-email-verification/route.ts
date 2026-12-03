import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getRepository, type StoredUser } from '@/lib/db';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/auth';
import { ensureVerifiedFirebaseAuthUser } from '@/lib/firebase-admin';
import { createFirebaseAuthUser } from '@/lib/firebase-auth-server';
import { getRequestLocale, st } from '@/lib/i18n-server';
import {
  DEFERRED_REG_COOKIE_NAME,
  MAX_EMAIL_PIN_ATTEMPTS,
  decryptDeferredAccount,
  encryptDeferredAccount,
  verifyEmailVerificationPin,
} from '@/lib/pending-registration';
import type { UserProfile } from '@/types/snapfix';

const completePinSchema = z.object({
  pin: z.string().trim().regex(/^\d{6}$/),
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
 * Completa la verificación de correo electrónico mediante el PIN de 6 dígitos
 * enviado al correo del usuario (Clientes, Nuevos Técnicos y Admin Máster).
 * Crea la cuenta en Firebase Authentication y en Cloud Firestore ÚNICAMENTE
 * cuando el usuario ingresa el PIN correcto.
 */
export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = completePinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa el PIN de verificación de 6 dígitos enviado a tu correo.',
            'Enter the 6-digit verification PIN sent to your email.'
          ),
        },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const rawReg = cookieStore.get(DEFERRED_REG_COOKIE_NAME)?.value || '';
    const deferred = rawReg ? decryptDeferredAccount(rawReg) : null;

    if (!deferred) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu sesión de verificación expiró. Solicita un nuevo PIN de 6 dígitos o vuelve a registrarte.',
            'Your verification session expired. Request a new 6-digit PIN or register again.'
          ),
        },
        { status: 400 }
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (deferred.verificationCodeExp < nowSec) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El PIN de 6 dígitos expiró (15 minutos). Presiona "Reenviar PIN" para recibir uno nuevo.',
            'This 6-digit PIN has expired (15 minutes). Click "Resend PIN" to receive a new one.'
          ),
        },
        { status: 400 }
      );
    }

    if (deferred.verificationAttempts >= MAX_EMAIL_PIN_ATTEMPTS) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Superaste el límite de intentos para este PIN. Presiona "Reenviar PIN" para generar uno nuevo.',
            'Too many failed attempts for this PIN. Click "Resend PIN" to generate a new one.'
          ),
        },
        { status: 429 }
      );
    }

    const pinMatches = verifyEmailVerificationPin(
      deferred.email,
      parsed.data.pin,
      deferred.verificationCodeHash
    );

    if (!pinMatches) {
      const nextAttempts = deferred.verificationAttempts + 1;
      const remaining = Math.max(0, MAX_EMAIL_PIN_ATTEMPTS - nextAttempts);
      const updatedToken = encryptDeferredAccount({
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
        verificationCodeHash: deferred.verificationCodeHash,
        verificationCodeExp: deferred.verificationCodeExp,
        verificationAttempts: nextAttempts,
      });

      const errRes = NextResponse.json(
        {
          error:
            remaining > 0
              ? st(
                  locale,
                  `PIN de verificación incorrecto. Te quedan ${remaining} intento(s).`,
                  `Incorrect verification PIN. ${remaining} attempt(s) remaining.`
                )
              : st(
                  locale,
                  'PIN incorrecto. Agotaste los intentos; presiona "Reenviar PIN" para recibir un código nuevo.',
                  'Incorrect PIN. No attempts left; click "Resend PIN" to receive a new code.'
                ),
        },
        { status: 400 }
      );
      errRes.cookies.set(DEFERRED_REG_COOKIE_NAME, updatedToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      });
      return errRes;
    }

    const repo = await getRepository();

    // Caso A: Verificación por PIN de una cuenta existente aún marcada como no verificada
    if (deferred.mode === 'verify_existing' && deferred.existingUserId) {
      const existingUser = await repo.findUserById(deferred.existingUserId);
      if (!existingUser) {
        return NextResponse.json(
          { error: st(locale, 'Cuenta no encontrada.', 'Account not found.') },
          { status: 404 }
        );
      }

      if (existingUser.firebaseUid || existingUser.email) {
        await ensureVerifiedFirebaseAuthUser({
          email: existingUser.email,
          password: deferred.password || crypto.randomBytes(12).toString('hex'),
          displayName: existingUser.name,
          preserveExistingPassword: true,
        });
      }

      const updatedExisting = await repo.updateUser(existingUser.id, {
        emailVerified: true,
      });
      const safeExisting = stripSecret(
        updatedExisting ?? { ...existingUser, emailVerified: true }
      );
      const keepSignedIn =
        parsed.data.keepSignedIn !== undefined
          ? parsed.data.keepSignedIn
          : deferred.keepSignedIn !== false;
      const token = await signSessionToken(safeExisting, { keepSignedIn });
      const redirectTo =
        safeExisting.role === 'MASTER_ADMIN'
          ? '/master-admin'
          : safeExisting.role === 'TECHNICIAN'
            ? '/admin'
            : '/dashboard';

      const res = NextResponse.json({ user: safeExisting, redirectTo });
      res.cookies.set(
        SESSION_COOKIE_NAME,
        token,
        buildSessionCookieOptions(keepSignedIn)
      );
      res.cookies.delete(DEFERRED_REG_COOKIE_NAME);
      return res;
    }

    // Caso B: Registro nuevo (Cliente, Nuevo Técnico o Admin Máster)
    if (deferred.role !== 'MASTER_ADMIN') {
      const [dupEmail, dupPhone] = await Promise.all([
        repo.findUserByEmailAndRole(deferred.email, deferred.role),
        deferred.phone
          ? repo.findUserByPhoneAndRole(
              deferred.phone,
              deferred.role,
              deferred.techProfileId
            )
          : Promise.resolve(null),
      ]);

      if (dupEmail && dupEmail.id !== deferred.techProfileId) {
        return NextResponse.json(
          {
            error:
              deferred.role === 'TECHNICIAN'
                ? st(
                    locale,
                    'Ya existe una cuenta de técnico registrada con este correo.',
                    'A technician account with this email already exists.'
                  )
                : st(
                    locale,
                    'Ya existe una cuenta de cliente registrada con este correo.',
                    'A client account with this email already exists.'
                  ),
          },
          { status: 409 }
        );
      }

      if (dupPhone) {
        return NextResponse.json(
          {
            error:
              deferred.role === 'TECHNICIAN'
                ? st(
                    locale,
                    'Ya existe una cuenta de técnico registrada con este número de teléfono.',
                    'A technician account with this phone number already exists.'
                  )
                : st(
                    locale,
                    'Ya existe una cuenta de cliente registrada con este número de teléfono.',
                    'A client account with this phone number already exists.'
                  ),
          },
          { status: 409 }
        );
      }
    }

    // Comprobar si ya existen otros roles vinculados al mismo correo para no sobrescribir su contraseña
    const existingOtherRoles = (await repo.findUsersByEmail(deferred.email)).filter(
      (u) => u.role !== deferred.role
    );

    let firebaseUid: string | undefined;
    const ensuredAuth = await ensureVerifiedFirebaseAuthUser({
      email: deferred.email,
      password: deferred.password,
      displayName: deferred.name,
      preserveExistingPassword: existingOtherRoles.length > 0,
    });

    if (ensuredAuth) {
      firebaseUid = ensuredAuth.uid;
    } else if (existingOtherRoles.length === 0) {
      const fallbackAuth = await createFirebaseAuthUser({
        email: deferred.email,
        password: deferred.password,
        displayName: deferred.name,
        sendVerificationEmail: false,
      });
      if (fallbackAuth?.uid) {
        firebaseUid = fallbackAuth.uid;
      }
    }

    const uidSuffix = firebaseUid || crypto.randomBytes(8).toString('hex');
    const passwordHash = await bcrypt.hash(deferred.password, 10);
    let savedUser: StoredUser | null = null;

    if (deferred.role === 'MASTER_ADMIN' && deferred.masterUserId) {
      savedUser = await repo.updateUser(deferred.masterUserId, {
        firebaseUid,
        name: deferred.name,
        email: deferred.email,
        passwordHash,
        masterConfigured: true,
        emailVerified: true,
      });
    } else if (deferred.role === 'TECHNICIAN' && deferred.techProfileId) {
      const slot = await repo.findUserById(deferred.techProfileId);
      if (slot && slot.role === 'TECHNICIAN') {
        savedUser = await repo.updateUser(slot.id, {
          firebaseUid,
          name: deferred.name,
          email: deferred.email,
          phone: deferred.phone ?? slot.phone,
          specialty: deferred.specialty ?? slot.specialty,
          passwordHash,
          emailVerified: true,
        });
      } else {
        savedUser = await repo.createUser({
          id: `tech_${uidSuffix}`,
          firebaseUid,
          name: deferred.name,
          email: deferred.email,
          phone: deferred.phone,
          specialty: deferred.specialty || 'Reparación Electrónica General',
          role: 'TECHNICIAN',
          passwordHash,
          pinHash: deferred.pinHash,
          authProvider: 'email',
          isActive: true,
          emailVerified: true,
        });
      }
    } else {
      const existingSameRole = await repo.findUserByEmailAndRole(
        deferred.email,
        deferred.role
      );
      if (existingSameRole) {
        savedUser = await repo.updateUser(existingSameRole.id, {
          firebaseUid,
          name: deferred.name,
          phone: deferred.phone ?? existingSameRole.phone,
          passwordHash,
          emailVerified: true,
          ...(deferred.pinHash ? { pinHash: deferred.pinHash } : {}),
        });
      } else {
        const scopedId =
          deferred.role === 'TECHNICIAN'
            ? `tech_${uidSuffix}`
            : `cli_${uidSuffix}`;
        savedUser = await repo.createUser({
          id: scopedId,
          firebaseUid,
          name: deferred.name,
          email: deferred.email,
          phone: deferred.phone,
          phoneVerified: deferred.role !== 'CLIENT',
          specialty:
            deferred.role === 'TECHNICIAN'
              ? deferred.specialty || 'Reparación Electrónica General'
              : undefined,
          role: deferred.role,
          passwordHash,
          pinHash: deferred.pinHash,
          authProvider: 'email',
          isActive: true,
          emailVerified: true,
        });
      }
    }

    if (!savedUser) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No se pudo activar tu cuenta tras verificar el PIN.',
            'Could not activate your account after verifying the PIN.'
          ),
        },
        { status: 500 }
      );
    }

    const safeUser = stripSecret(savedUser);
    const keepSignedIn =
      parsed.data.keepSignedIn !== undefined
        ? parsed.data.keepSignedIn
        : deferred.keepSignedIn !== false;
    const sessionToken = await signSessionToken(safeUser, { keepSignedIn });
    const redirectTo =
      safeUser.role === 'MASTER_ADMIN'
        ? '/master-admin'
        : safeUser.role === 'TECHNICIAN'
          ? '/admin'
          : '/dashboard';

    const response = NextResponse.json({
      user: safeUser,
      redirectTo,
      message: st(
        locale,
        `¡Correo verificado con éxito! Bienvenido, ${safeUser.name}.`,
        `Email verified successfully! Welcome, ${safeUser.name}.`
      ),
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      sessionToken,
      buildSessionCookieOptions(keepSignedIn)
    );
    response.cookies.delete(DEFERRED_REG_COOKIE_NAME);
    return response;
  } catch (error) {
    console.error('[POST /api/auth/complete-email-verification]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo verificar el PIN de correo electrónico.',
          'Could not verify the email PIN.'
        ),
      },
      { status: 500 }
    );
  }
}

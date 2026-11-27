import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { getRepository, type StoredUser } from '@/lib/db';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth';
import {
  DEFERRED_REG_COOKIE_NAME,
  decryptDeferredAccount,
} from '@/lib/pending-registration';
import type { UserProfile } from '@/types/snapfix';

function stripSecret(user: StoredUser): UserProfile {
  const { passwordHash: _p, pinHash: _pin, pinEncrypted: _pinEnc, ...safeUser } = user;
  void _p;
  void _pin;
  void _pinEnc;
  return safeUser;
}

/**
 * Endpoint auxiliar para comprobar si una cuenta pendiente ya completó la verificación por PIN de 6 dígitos.
 */
export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawReg = cookieStore.get(DEFERRED_REG_COOKIE_NAME)?.value;
    if (!rawReg) {
      return NextResponse.json({ verified: false });
    }

    const deferred = decryptDeferredAccount(rawReg);
    if (!deferred) {
      return NextResponse.json({ verified: false });
    }

    const repo = await getRepository();
    const found = await repo.findUserByEmailAndRole(deferred.email, deferred.role);
    if (!found || !found.emailVerified) {
      return NextResponse.json({ verified: false });
    }

    if (found.passwordHash) {
      const valid = await bcrypt.compare(deferred.password, found.passwordHash);
      if (!valid) {
        return NextResponse.json({ verified: false });
      }
    }

    const safeUser = stripSecret(found);
    const token = await signSessionToken(safeUser);
    const response = NextResponse.json({ verified: true, user: safeUser });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    response.cookies.delete(DEFERRED_REG_COOKIE_NAME);
    return response;
  } catch (error) {
    console.error('[POST /api/auth/check-verified]', error);
    return NextResponse.json({ verified: false });
  }
}

import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getRepository, type StoredUser } from '@/lib/db';
import {
  PENDING_REG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  isAutoVerifiedAuthProvider,
  readPendingRegistrationCookie,
  signSessionToken,
  verifyMasterPinGateToken,
  verifyTechPinGateToken,
} from '@/lib/auth';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { normalizePhone } from '@/lib/phone';
import {
  clearPendingTechClaims,
  getPendingTechClaims,
} from '@/lib/firebase-admin';
import type { UserProfile } from '@/types/snapfix';

const loginSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('email'),
    email: z.string().email(),
    password: z.string().min(4),
    firebaseIdToken: z.string().optional(),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('firebase-token'),
    firebaseIdToken: z.string().min(10),
    masterPinToken: z.string().optional(),
    techPinToken: z.string().optional(),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('master-admin'),
    email: z.string().email(),
    password: z.string().min(4),
    masterPinToken: z.string().min(10),
    firebaseIdToken: z.string().optional(),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('technician'),
    email: z.string().email(),
    password: z.string().min(4),
    pinToken: z.string().min(10),
    firebaseIdToken: z.string().optional(),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('google'),
    role: z.enum(['CLIENT', 'TECHNICIAN', 'MASTER_ADMIN']).optional(),
    email: z.string().email().optional(),
    name: z.string().optional(),
    phone: z.string().optional(),
    specialty: z.string().optional(),
    avatarUrl: z.string().optional(),
    pinToken: z.string().optional(),
    masterPinToken: z.string().optional(),
    firebaseIdToken: z.string().min(10),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('phone'),
    role: z.enum(['CLIENT', 'TECHNICIAN', 'MASTER_ADMIN']).optional(),
    name: z.string().optional(),
    specialty: z.string().optional(),
    pinToken: z.string().optional(),
    masterPinToken: z.string().optional(),
    firebaseIdToken: z.string().min(10),
    keepSignedIn: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('anonymous'),
    role: z.enum(['CLIENT', 'TECHNICIAN']).optional(),
    name: z.string().optional(),
    pinToken: z.string().optional(),
    firebaseIdToken: z.string().min(10),
    keepSignedIn: z.boolean().optional(),
  }),
]);

function stripSecret(user: StoredUser): UserProfile {
  const { passwordHash: _p, pinHash: _pin, pinEncrypted: _pinEnc, ...safeUser } = user;
  void _p;
  void _pin;
  void _pinEnc;
  return safeUser;
}

export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Datos de inicio de sesión inválidos.',
            'Invalid sign-in details.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const pendingCookie = await readPendingRegistrationCookie();
    let userProfile: UserProfile | null = null;
    let shouldClearPendingCookie = false;

    if (parsed.data.mode === 'firebase-token') {
      const verifiedFb = await verifyFirebaseIdToken(parsed.data.firebaseIdToken);
      if (!verifiedFb || !verifiedFb.email) {
        return NextResponse.json(
          { error: 'Tu sesión de verificación expiró. Inicia sesión nuevamente.' },
          { status: 401 }
        );
      }

      const verifiedEmail = verifiedFb.email;

      if (!verifiedFb.emailVerified) {
        return NextResponse.json(
          {
            code: 'EMAIL_NOT_VERIFIED',
            email: verifiedEmail,
            error: st(
              locale,
              'Tu correo electrónico aún no ha sido verificado. Ingresa el PIN de 6 dígitos enviado a tu correo.',
              'Your email has not been verified yet. Enter the 6-digit PIN sent to your email.'
            ),
          },
          { status: 403 }
        );
      }

      const matchingPending =
        pendingCookie && pendingCookie.email === verifiedEmail ? pendingCookie : null;
      const pendingClaims = await getPendingTechClaims(verifiedFb.uid);

      // 1. Verificación completada de Admin Máster
      if (parsed.data.masterPinToken || matchingPending?.role === 'MASTER_ADMIN') {
        if (!parsed.data.masterPinToken) {
          return NextResponse.json(
            { error: 'Se requiere validación previa del PIN maestro de 6 dígitos.' },
            { status: 403 }
          );
        }
        const masterGate = await verifyMasterPinGateToken(parsed.data.masterPinToken);
        if (!masterGate) {
          return NextResponse.json(
            { error: 'La autorización del PIN maestro expiró. Ingresa tu PIN nuevamente.' },
            { status: 401 }
          );
        }

        if (matchingPending?.role === 'MASTER_ADMIN') {
          if (
            matchingPending.masterUserId &&
            matchingPending.masterUserId !== masterGate.masterUserId
          ) {
            return NextResponse.json(
              { error: 'La sesión del PIN maestro no coincide.' },
              { status: 403 }
            );
          }
          const updated = await repo.updateUser(masterGate.masterUserId, {
            firebaseUid: verifiedFb.uid,
            name: matchingPending.name,
            email: verifiedEmail,
            passwordHash: matchingPending.passwordHash,
            masterConfigured: true,
            emailVerified: true,
          });
          if (!updated) {
            return NextResponse.json(
              { error: 'No se pudo completar la activación del Admin Máster.' },
              { status: 500 }
            );
          }
          userProfile = stripSecret(updated);
          shouldClearPendingCookie = true;
        } else {
          const master = await repo.findUserById(masterGate.masterUserId);
          if (
            !master ||
            master.role !== 'MASTER_ADMIN' ||
            master.email.trim().toLowerCase() !== verifiedEmail
          ) {
            return NextResponse.json(
              { error: 'Esta cuenta no corresponde al correo principal del Admin Máster.' },
              { status: 403 }
            );
          }
          if (!master.emailVerified) {
            const updated = await repo.updateUser(master.id, { emailVerified: true });
            userProfile = stripSecret(updated ?? { ...master, emailVerified: true });
          } else {
            userProfile = stripSecret(master);
          }
        }
      }
      // 2. Verificación completada de Técnico (estrictamente rol TECHNICIAN)
      else if (
        parsed.data.techPinToken ||
        matchingPending?.role === 'TECHNICIAN' ||
        pendingClaims?.pr === 'TECHNICIAN'
      ) {
        if (!parsed.data.techPinToken) {
          return NextResponse.json(
            {
              error:
                'Esta cuenta pertenece a personal de taller. Ingresa desde "Soy Técnico" con tu PIN de 6 dígitos.',
            },
            { status: 403 }
          );
        }
        const techGate = await verifyTechPinGateToken(parsed.data.techPinToken);
        if (!techGate) {
          return NextResponse.json(
            { error: 'La autorización del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.' },
            { status: 401 }
          );
        }

        const foundTech = await repo.findUserByEmailAndRole(
          verifiedEmail,
          'TECHNICIAN'
        );

        if (foundTech) {
          if (techGate.techUserId && foundTech.id !== techGate.techUserId) {
            return NextResponse.json(
              { error: 'El correo no corresponde al PIN personal ingresado.' },
              { status: 403 }
            );
          }
          if (foundTech.isActive === false) {
            return NextResponse.json(
              { error: 'Tu cuenta de técnico está suspendida. Contacta al Admin Máster.' },
              { status: 403 }
            );
          }
          if (!foundTech.emailVerified) {
            const updated = await repo.updateUser(foundTech.id, { emailVerified: true });
            userProfile = stripSecret(updated ?? { ...foundTech, emailVerified: true });
          } else {
            userProfile = stripSecret(foundTech);
          }
        } else {
          if (techGate.techUserId && techGate.techUserId !== verifiedFb.uid) {
            return NextResponse.json(
              { error: 'El correo no corresponde al PIN personal ingresado.' },
              { status: 403 }
            );
          }
          const created = await repo.createUser({
            id: `tech_${verifiedFb.uid}`,
            firebaseUid: verifiedFb.uid,
            email: verifiedEmail,
            name:
              matchingPending?.name ||
              verifiedFb.displayName ||
              verifiedEmail.split('@')[0],
            phone: matchingPending?.phone || pendingClaims?.pn,
            specialty:
              matchingPending?.specialty ||
              pendingClaims?.sp ||
              'Reparación Electrónica General',
            role: 'TECHNICIAN',
            passwordHash: matchingPending?.passwordHash,
            pinHash: pendingClaims?.ph,
            authProvider: 'email',
            isActive: true,
            emailVerified: true,
          });
          if (pendingClaims) {
            await clearPendingTechClaims(verifiedFb.uid);
          }
          shouldClearPendingCookie = true;
          userProfile = stripSecret(created);
        }
      }
      // 3. Verificación completada de Cliente (estrictamente rol CLIENT)
      else {
        const foundClient = await repo.findUserByEmailAndRole(verifiedEmail, 'CLIENT');
        if (foundClient) {
          if (foundClient.isActive === false) {
            return NextResponse.json(
              { error: 'Tu cuenta de cliente se encuentra suspendida.' },
              { status: 403 }
            );
          }
          if (!foundClient.emailVerified) {
            const updated = await repo.updateUser(foundClient.id, { emailVerified: true });
            userProfile = stripSecret(updated ?? { ...foundClient, emailVerified: true });
          } else {
            userProfile = stripSecret(foundClient);
          }
        } else {
          const created = await repo.createUser({
            id: `cli_${verifiedFb.uid}`,
            firebaseUid: verifiedFb.uid,
            email: verifiedEmail,
            name:
              matchingPending?.name ||
              verifiedFb.displayName ||
              verifiedEmail.split('@')[0],
            phone: matchingPending?.phone,
            passwordHash: matchingPending?.passwordHash,
            role: 'CLIENT',
            authProvider: verifiedFb.providerIds.includes('google.com')
              ? 'google'
              : 'email',
            isActive: true,
            emailVerified: true,
          });
          shouldClearPendingCookie = true;
          userProfile = stripSecret(created);
        }
      }
    } else if (parsed.data.mode === 'master-admin') {
      const gate = await verifyMasterPinGateToken(parsed.data.masterPinToken);
      if (!gate) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'La autorización del PIN maestro expiró. Ingresa tu PIN nuevamente.',
              'Master PIN authorization expired. Enter your PIN again.'
            ),
          },
          { status: 401 }
        );
      }

      const master = await repo.findUserById(gate.masterUserId);
      if (!master || master.role !== 'MASTER_ADMIN') {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Cuenta de Admin Máster no encontrada.',
              'Master Admin account not found.'
            ),
          },
          { status: 404 }
        );
      }

      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const matchingPending =
        pendingCookie &&
        pendingCookie.role === 'MASTER_ADMIN' &&
        pendingCookie.email === normalizedEmail
          ? pendingCookie
          : null;

      if (
        !matchingPending &&
        normalizedEmail !== master.email.trim().toLowerCase()
      ) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'El correo principal o la contraseña del Admin Máster son incorrectos.',
              'Incorrect Master Admin primary email or password.'
            ),
          },
          { status: 401 }
        );
      }

      const verifiedFb = parsed.data.firebaseIdToken
        ? await verifyFirebaseIdToken(parsed.data.firebaseIdToken)
        : null;
      const fbMatches = Boolean(verifiedFb && verifiedFb.email === normalizedEmail);

      const storedHash = matchingPending?.passwordHash || master.passwordHash;
      if (storedHash) {
        const valid = await bcrypt.compare(parsed.data.password, storedHash);
        if (!valid) {
          const otherRoles = (await repo.findUsersByEmail(normalizedEmail)).filter(
            (u) => u.id !== master.id
          );
          if (fbMatches && !matchingPending && otherRoles.length === 0) {
            const refreshedHash = await bcrypt.hash(parsed.data.password, 10);
            await repo.updateUser(master.id, { passwordHash: refreshedHash });
          } else {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'El correo principal o la contraseña del Admin Máster son incorrectos.',
                  'Incorrect Master Admin primary email or password.'
                ),
              },
              { status: 401 }
            );
          }
        }
      } else if (!fbMatches) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'El correo principal o la contraseña del Admin Máster son incorrectos.',
              'Incorrect Master Admin primary email or password.'
            ),
          },
          { status: 401 }
        );
      }

      const isEmailVerified = fbMatches
        ? Boolean(verifiedFb?.emailVerified)
        : Boolean(master.emailVerified && !matchingPending);

      if (!isEmailVerified) {
        return NextResponse.json(
          {
            code: 'EMAIL_NOT_VERIFIED',
            email: normalizedEmail,
            error: st(
              locale,
              'Correo no verificado. Ingresa el PIN de 6 dígitos enviado a tu correo principal antes de acceder al Portal Admin Máster.',
              'Email not verified. Enter the 6-digit PIN sent to your primary email before accessing the Master Admin Portal.'
            ),
          },
          { status: 403 }
        );
      }

      if (matchingPending) {
        const updated = await repo.updateUser(master.id, {
          name: matchingPending.name,
          email: normalizedEmail,
          passwordHash: matchingPending.passwordHash,
          masterConfigured: true,
          emailVerified: true,
        });
        userProfile = stripSecret(updated ?? { ...master, emailVerified: true });
        shouldClearPendingCookie = true;
      } else if (!master.emailVerified) {
        const updated = await repo.updateUser(master.id, { emailVerified: true });
        userProfile = stripSecret(updated ?? { ...master, emailVerified: true });
      } else {
        userProfile = stripSecret(master);
      }
    } else if (parsed.data.mode === 'google') {
      const verifiedFb = await verifyFirebaseIdToken(parsed.data.firebaseIdToken);
      if (!verifiedFb || !verifiedFb.email || !verifiedFb.emailVerified) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Tu sesión de Google no pudo verificarse o el correo no está verificado.',
              'Your Google session could not be verified or the email is not verified.'
            ),
          },
          { status: 401 }
        );
      }

      const targetRole = parsed.data.role ?? 'CLIENT';
      const verifiedEmail = verifiedFb.email;
      const verifiedName =
        parsed.data.name?.trim() ||
        verifiedFb.displayName ||
        verifiedEmail.split('@')[0];
      const verifiedAvatar = verifiedFb.photoUrl || parsed.data.avatarUrl;

      if (targetRole === 'MASTER_ADMIN') {
        if (!parsed.data.masterPinToken) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Se requiere validación previa del PIN maestro de 6 dígitos.',
                'Master 6-digit PIN verification is required first.'
              ),
            },
            { status: 403 }
          );
        }
        const masterGate = await verifyMasterPinGateToken(parsed.data.masterPinToken);
        if (!masterGate) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'La autorización del PIN maestro expiró. Ingresa tu PIN nuevamente.',
                'Master PIN authorization expired. Enter your PIN again.'
              ),
            },
            { status: 401 }
          );
        }

        const master = await repo.findUserById(masterGate.masterUserId);
        if (!master || master.role !== 'MASTER_ADMIN') {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Cuenta de Admin Máster no encontrada.',
                'Master Admin account not found.'
              ),
            },
            { status: 404 }
          );
        }

        const isConfigured = Boolean(
          master.masterConfigured &&
            master.email &&
            master.email.toLowerCase() !== 'admin@snapfix.io'
        );

        if (isConfigured && master.email.trim().toLowerCase() !== verifiedEmail) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Esta cuenta de Google no corresponde al correo principal del Admin Máster.',
                'This Google account does not match the Master Admin primary email.'
              ),
            },
            { status: 403 }
          );
        }

        const updated = await repo.updateUser(master.id, {
          firebaseUid: verifiedFb.uid,
          email: verifiedEmail,
          name: isConfigured ? master.name : verifiedName,
          avatarUrl: verifiedAvatar || master.avatarUrl,
          authProvider: isConfigured ? master.authProvider : 'google',
          masterConfigured: true,
          emailVerified: true,
        });
        userProfile = stripSecret(updated ?? { ...master, email: verifiedEmail, emailVerified: true });
      } else if (targetRole === 'TECHNICIAN') {
        if (!parsed.data.pinToken) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Se requiere validación previa del PIN de técnico de 6 dígitos.',
                '6-digit Technician PIN verification is required first.'
              ),
            },
            { status: 403 }
          );
        }
        const gate = await verifyTechPinGateToken(parsed.data.pinToken);
        if (!gate) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'La autorización del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.',
                'PIN authorization expired. Enter your 6-digit PIN again.'
              ),
            },
            { status: 401 }
          );
        }

        if (gate.techUserId) {
          const slot = await repo.findUserById(gate.techUserId);
          if (!slot || slot.role !== 'TECHNICIAN') {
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
          if (slot.isActive === false) {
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

          if (slot.email?.trim()) {
            const matchesEmail = slot.email.trim().toLowerCase() === verifiedEmail;
            const matchesUid = Boolean(slot.firebaseUid && slot.firebaseUid === verifiedFb.uid);
            if (!matchesEmail && !matchesUid) {
              return NextResponse.json(
                {
                  error: st(
                    locale,
                    'Este correo de Google no corresponde al PIN personal ingresado.',
                    'This Google email does not match the entered personal PIN.'
                  ),
                },
                { status: 403 }
              );
            }
            const updated = await repo.updateUser(slot.id, {
              firebaseUid: verifiedFb.uid,
              avatarUrl: verifiedAvatar || slot.avatarUrl,
              emailVerified: true,
            });
            userProfile = stripSecret(updated ?? { ...slot, emailVerified: true });
          } else {
            const conflictingTech = await repo.findUserByEmailAndRole(verifiedEmail, 'TECHNICIAN');
            if (conflictingTech && conflictingTech.id !== slot.id) {
              return NextResponse.json(
                {
                  error: st(
                    locale,
                    'Este correo de Google ya está vinculado a otra cuenta de técnico.',
                    'This Google email is already linked to another technician account.'
                  ),
                },
                { status: 409 }
              );
            }
            const updated = await repo.updateUser(slot.id, {
              firebaseUid: verifiedFb.uid,
              email: verifiedEmail,
              name: parsed.data.name?.trim() || slot.name || verifiedName,
              phone: parsed.data.phone?.trim() || slot.phone,
              specialty: parsed.data.specialty?.trim() || slot.specialty,
              authProvider: 'google',
              avatarUrl: verifiedAvatar || slot.avatarUrl,
              emailVerified: true,
            });
            userProfile = stripSecret(updated ?? { ...slot, email: verifiedEmail, emailVerified: true });
          }
        } else {
          const existingTech =
            (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'TECHNICIAN')) ??
            (await repo.findUserByEmailAndRole(verifiedEmail, 'TECHNICIAN'));

          if (existingTech) {
            if (existingTech.isActive === false) {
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
            const updated = await repo.updateUser(existingTech.id, {
              firebaseUid: verifiedFb.uid,
              avatarUrl: verifiedAvatar || existingTech.avatarUrl,
              emailVerified: true,
            });
            userProfile = stripSecret(updated ?? { ...existingTech, emailVerified: true });
          } else {
            const created = await repo.createUser({
              id: `tech_${verifiedFb.uid}`,
              firebaseUid: verifiedFb.uid,
              email: verifiedEmail,
              name: verifiedName,
              phone: parsed.data.phone?.trim() || undefined,
              specialty:
                parsed.data.specialty?.trim() || 'Reparación Electrónica General',
              role: 'TECHNICIAN',
              authProvider: 'google',
              avatarUrl: verifiedAvatar,
              isActive: true,
              emailVerified: true,
            });
            userProfile = stripSecret(created);
          }
        }
      } else {
        // Permite a un técnico o Admin Máster usar su mismo correo Google verificado para acceder también como Cliente
        const existingClient =
          (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'CLIENT')) ??
          (await repo.findUserByEmailAndRole(verifiedEmail, 'CLIENT'));

        if (existingClient) {
          if (existingClient.isActive === false) {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Tu cuenta de cliente se encuentra suspendida.',
                  'Your client account is suspended.'
                ),
              },
              { status: 403 }
            );
          }
          const updated = await repo.updateUser(existingClient.id, {
            firebaseUid: verifiedFb.uid,
            email: existingClient.email || verifiedEmail,
            avatarUrl: verifiedAvatar || existingClient.avatarUrl,
            emailVerified: true,
          });
          userProfile = stripSecret(updated ?? { ...existingClient, emailVerified: true });
        } else {
          const created = await repo.createUser({
            id: `cli_${verifiedFb.uid}`,
            firebaseUid: verifiedFb.uid,
            email: verifiedEmail,
            name: verifiedName,
            role: 'CLIENT',
            authProvider: 'google',
            avatarUrl: verifiedAvatar,
            isActive: true,
            emailVerified: true,
          });
          userProfile = stripSecret(created);
        }
      }
    } else if (parsed.data.mode === 'phone') {
      const verifiedFb = await verifyFirebaseIdToken(parsed.data.firebaseIdToken);
      if (!verifiedFb || !verifiedFb.phoneNumber) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se pudo verificar tu número de teléfono. Solicita un nuevo código SMS.',
              'Could not verify your phone number. Please request a new SMS code.'
            ),
          },
          { status: 401 }
        );
      }

      const targetRole = parsed.data.role ?? 'CLIENT';
      const verifiedPhone = verifiedFb.phoneNumber;
      const defaultName = parsed.data.name?.trim() || verifiedFb.displayName || verifiedPhone;

      if (targetRole === 'MASTER_ADMIN') {
        if (!parsed.data.masterPinToken) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Se requiere validación previa del PIN maestro de 6 dígitos.',
                'Master 6-digit PIN verification is required first.'
              ),
            },
            { status: 403 }
          );
        }
        const masterGate = await verifyMasterPinGateToken(parsed.data.masterPinToken);
        if (!masterGate) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'La autorización del PIN maestro expiró. Ingresa tu PIN nuevamente.',
                'Master PIN authorization expired. Enter your PIN again.'
              ),
            },
            { status: 401 }
          );
        }
        const master = await repo.findUserById(masterGate.masterUserId);
        if (!master || master.role !== 'MASTER_ADMIN') {
          return NextResponse.json(
            { error: st(locale, 'Cuenta de Admin Máster no encontrada.', 'Master Admin account not found.') },
            { status: 404 }
          );
        }
        if (
          master.phone?.trim() &&
          normalizePhone(master.phone) !== normalizePhone(verifiedPhone) &&
          master.firebaseUid !== verifiedFb.uid
        ) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Este número de teléfono no coincide con el registrado en el Admin Máster.',
                'This phone number does not match the registered Master Admin phone.'
              ),
            },
            { status: 403 }
          );
        }
        const updated = await repo.updateUser(master.id, {
          phone: verifiedPhone,
          firebaseUid: master.firebaseUid || verifiedFb.uid,
          emailVerified: true,
        });
        userProfile = stripSecret(updated ?? { ...master, phone: verifiedPhone, emailVerified: true });
      } else if (targetRole === 'TECHNICIAN') {
        if (!parsed.data.pinToken) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Se requiere validación previa del PIN de técnico de 6 dígitos.',
                '6-digit Technician PIN verification is required first.'
              ),
            },
            { status: 403 }
          );
        }
        const gate = await verifyTechPinGateToken(parsed.data.pinToken);
        if (!gate) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'La autorización del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.',
                'PIN authorization expired. Enter your 6-digit PIN again.'
              ),
            },
            { status: 401 }
          );
        }

        if (gate.techUserId) {
          const slot = await repo.findUserById(gate.techUserId);
          if (!slot || slot.role !== 'TECHNICIAN') {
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
          if (slot.isActive === false) {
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

          if (
            slot.phone?.trim() &&
            normalizePhone(slot.phone) !== normalizePhone(verifiedPhone) &&
            slot.firebaseUid !== verifiedFb.uid
          ) {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Este número de teléfono no corresponde al PIN personal ingresado.',
                  'This phone number does not match the entered personal PIN.'
                ),
              },
              { status: 403 }
            );
          }

          const conflict = await repo.findUserByPhoneAndRole(
            verifiedPhone,
            'TECHNICIAN',
            slot.id
          );
          if (conflict) {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Este número de teléfono ya está vinculado a otro técnico.',
                  'This phone number is already linked to another technician.'
                ),
              },
              { status: 409 }
            );
          }

          const updated = await repo.updateUser(slot.id, {
            firebaseUid: verifiedFb.uid,
            phone: verifiedPhone,
            name: parsed.data.name?.trim() || slot.name || defaultName,
            specialty: parsed.data.specialty?.trim() || slot.specialty,
            authProvider: slot.email?.trim() ? slot.authProvider : 'phone',
            emailVerified: true,
          });
          userProfile = stripSecret(updated ?? { ...slot, phone: verifiedPhone, emailVerified: true });
        } else {
          const existingTech =
            (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'TECHNICIAN')) ??
            (await repo.findUserByPhoneAndRole(verifiedPhone, 'TECHNICIAN'));

          if (existingTech) {
            if (existingTech.isActive === false) {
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
            const updated = await repo.updateUser(existingTech.id, {
              firebaseUid: verifiedFb.uid,
              phone: verifiedPhone,
              emailVerified: true,
            });
            userProfile = stripSecret(updated ?? { ...existingTech, emailVerified: true });
          } else {
            const created = await repo.createUser({
              id: `tech_${verifiedFb.uid}`,
              firebaseUid: verifiedFb.uid,
              email: '',
              name: defaultName,
              phone: verifiedPhone,
              specialty:
                parsed.data.specialty?.trim() || 'Reparación Electrónica General',
              role: 'TECHNICIAN',
              authProvider: 'phone',
              isActive: true,
              emailVerified: true,
            });
            userProfile = stripSecret(created);
          }
        }
      } else {
        const existingClient =
          (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'CLIENT')) ??
          (await repo.findUserByPhoneAndRole(verifiedPhone, 'CLIENT'));

        if (existingClient) {
          if (existingClient.isActive === false) {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Tu cuenta de cliente se encuentra suspendida.',
                  'Your client account is suspended.'
                ),
              },
              { status: 403 }
            );
          }
          const updated = await repo.updateUser(existingClient.id, {
            firebaseUid: verifiedFb.uid,
            phone: verifiedPhone,
            phoneVerified: true,
            emailVerified: true,
          });
          userProfile = stripSecret(
            updated ?? {
              ...existingClient,
              phone: verifiedPhone,
              phoneVerified: true,
              emailVerified: true,
            }
          );
        } else {
          const created = await repo.createUser({
            id: `cli_${verifiedFb.uid}`,
            firebaseUid: verifiedFb.uid,
            email: '',
            name: defaultName,
            phone: verifiedPhone,
            phoneVerified: true,
            role: 'CLIENT',
            authProvider: 'phone',
            isActive: true,
            emailVerified: true,
          });
          userProfile = stripSecret(created);
        }
      }
    } else if (parsed.data.mode === 'anonymous') {
      const verifiedFb = await verifyFirebaseIdToken(parsed.data.firebaseIdToken);
      if (!verifiedFb) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se pudo iniciar la sesión anónima. Intenta nuevamente.',
              'Could not verify anonymous sign-in. Please try again.'
            ),
          },
          { status: 401 }
        );
      }

      const targetRole = parsed.data.role ?? 'CLIENT';

      if (targetRole === 'TECHNICIAN') {
        if (!parsed.data.pinToken) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Se requiere validación previa del PIN de técnico de 6 dígitos.',
                '6-digit Technician PIN verification is required first.'
              ),
            },
            { status: 403 }
          );
        }
        const gate = await verifyTechPinGateToken(parsed.data.pinToken);
        if (!gate) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'La autorización del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.',
                'PIN authorization expired. Enter your 6-digit PIN again.'
              ),
            },
            { status: 401 }
          );
        }

        if (gate.techUserId) {
          const slot = await repo.findUserById(gate.techUserId);
          if (!slot || slot.role !== 'TECHNICIAN') {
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
          if (slot.isActive === false) {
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
          const updated = await repo.updateUser(slot.id, {
            firebaseUid: slot.firebaseUid || verifiedFb.uid,
            emailVerified: true,
          });
          userProfile = stripSecret(updated ?? { ...slot, emailVerified: true });
        } else {
          const existingAnonTech =
            (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'TECHNICIAN')) ??
            (await repo.findUserById(`tech_${verifiedFb.uid}`));

          if (existingAnonTech) {
            if (existingAnonTech.isActive === false) {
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
            userProfile = stripSecret(existingAnonTech);
          } else {
            const shortCode = verifiedFb.uid.slice(0, 5).toUpperCase();
            const created = await repo.createUser({
              id: `tech_${verifiedFb.uid}`,
              firebaseUid: verifiedFb.uid,
              email: '',
              name:
                parsed.data.name?.trim() ||
                st(locale, `Técnico Invitado #${shortCode}`, `Guest Technician #${shortCode}`),
              specialty: 'Reparación Electrónica General',
              role: 'TECHNICIAN',
              authProvider: 'anonymous',
              isActive: true,
              emailVerified: true,
            });
            userProfile = stripSecret(created);
          }
        }
      } else {
        const existingAnonClient =
          (await repo.findUserByFirebaseUidAndRole(verifiedFb.uid, 'CLIENT')) ??
          (await repo.findUserById(`cli_${verifiedFb.uid}`));

        if (existingAnonClient) {
          if (existingAnonClient.isActive === false) {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Tu cuenta de cliente se encuentra suspendida.',
                  'Your client account is suspended.'
                ),
              },
              { status: 403 }
            );
          }
          userProfile = stripSecret(existingAnonClient);
        } else {
          const shortCode = verifiedFb.uid.slice(0, 5).toUpperCase();
          const created = await repo.createUser({
            id: `cli_${verifiedFb.uid}`,
            firebaseUid: verifiedFb.uid,
            email: '',
            name:
              parsed.data.name?.trim() ||
              st(locale, `Cliente Invitado #${shortCode}`, `Guest Client #${shortCode}`),
            role: 'CLIENT',
            authProvider: 'anonymous',
            isActive: true,
            emailVerified: true,
          });
          userProfile = stripSecret(created);
        }
      }
    } else if (parsed.data.mode === 'technician') {
      // Login EXCLUSIVO de Técnico (credenciales diferenciadas de las cuentas de Cliente)
      const gate = await verifyTechPinGateToken(parsed.data.pinToken);
      if (!gate) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'La autorización del PIN expiró. Ingresa tu PIN de 6 dígitos nuevamente.',
              'PIN authorization expired. Enter your 6-digit PIN again.'
            ),
          },
          { status: 401 }
        );
      }

      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      if (gate.techUserId) {
        const slot = await repo.findUserById(gate.techUserId);
        if (slot && slot.role === 'TECHNICIAN' && !slot.email?.trim()) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Este PIN todavía no tiene un usuario vinculado. Usa la pestaña "Crear Cuenta" para registrar tu correo.',
                'This PIN does not have a linked account yet. Use the "Create Account" tab to register your email.'
              ),
            },
            { status: 400 }
          );
        }
      }

      const foundTech = await repo.findUserByEmailAndRole(normalizedEmail, 'TECHNICIAN');
      const verifiedFb = parsed.data.firebaseIdToken
        ? await verifyFirebaseIdToken(parsed.data.firebaseIdToken)
        : null;
      const fbMatches = Boolean(verifiedFb && verifiedFb.email === normalizedEmail);

      if (!foundTech) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Cuenta de técnico no encontrada o acceso revocado por el Admin Máster.',
              'Technician account not found or access revoked by the Master Admin.'
            ),
          },
          { status: 401 }
        );
      }

      if (gate.techUserId && foundTech.id !== gate.techUserId) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'El correo no corresponde al PIN personal ingresado. Verifica tu cuenta de técnico.',
              'This email does not match the entered personal PIN. Check your technician account.'
            ),
          },
          { status: 403 }
        );
      }

      if (foundTech.isActive === false) {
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

      // Validar contraseña estrictamente contra la credencial propia de la cuenta de Técnico.
      // Si el técnico restableció su contraseña vía correo (y no comparte correo con otro rol), sincroniza su hash.
      if (foundTech.passwordHash) {
        const valid = await bcrypt.compare(parsed.data.password, foundTech.passwordHash);
        if (!valid) {
          const otherRoles = (await repo.findUsersByEmail(normalizedEmail)).filter(
            (u) => u.id !== foundTech.id
          );
          if (fbMatches && otherRoles.length === 0) {
            const refreshedHash = await bcrypt.hash(parsed.data.password, 10);
            await repo.updateUser(foundTech.id, { passwordHash: refreshedHash });
          } else {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Correo o contraseña de técnico incorrectos.',
                  'Incorrect technician email or password.'
                ),
              },
              { status: 401 }
            );
          }
        }
      } else if (!fbMatches) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Correo o contraseña de técnico incorrectos.',
              'Incorrect technician email or password.'
            ),
          },
          { status: 401 }
        );
      }

      const isTechVerified =
        foundTech.emailVerified === true ||
        (fbMatches && Boolean(verifiedFb?.emailVerified));

      if (!isTechVerified) {
        return NextResponse.json(
          {
            code: 'EMAIL_NOT_VERIFIED',
            email: foundTech.email,
            error: st(
              locale,
              'Correo no verificado. Ingresa el PIN de 6 dígitos enviado a tu correo antes de ingresar al Portal Técnico.',
              'Email not verified. Enter the 6-digit PIN sent to your email before entering the Technician Portal.'
            ),
          },
          { status: 403 }
        );
      }

      if (!foundTech.emailVerified) {
        const updated = await repo.updateUser(foundTech.id, { emailVerified: true });
        userProfile = stripSecret(updated ?? { ...foundTech, emailVerified: true });
      } else {
        userProfile = stripSecret(foundTech);
      }
    } else {
      // Login EXCLUSIVO de Cliente (credenciales diferenciadas de las cuentas de Técnico)
      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const verifiedFb = parsed.data.firebaseIdToken
        ? await verifyFirebaseIdToken(parsed.data.firebaseIdToken)
        : null;
      const fbMatches = Boolean(verifiedFb && verifiedFb.email === normalizedEmail);

      const foundClient = await repo.findUserByEmailAndRole(normalizedEmail, 'CLIENT');

      if (!foundClient) {
        const otherProfiles = await repo.findUsersByEmail(normalizedEmail);
        if (otherProfiles.length > 0) {
          return NextResponse.json(
            {
              error: st(
                locale,
                'Aún no tienes una cuenta de Cliente con este correo. Usa la pestaña "Crear Cuenta" para registrarte como cliente (puedes usar tu mismo correo).',
                'You do not have a Client account with this email yet. Use the "Create Account" tab to register as a client (you can use the same email).'
              ),
            },
            { status: 401 }
          );
        }
        return NextResponse.json(
          {
            error: st(
              locale,
              'Correo o contraseña incorrectos.',
              'Incorrect email or password.'
            ),
          },
          { status: 401 }
        );
      }

      if (foundClient.isActive === false) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Tu cuenta de cliente se encuentra suspendida.',
              'Your client account is suspended.'
            ),
          },
          { status: 403 }
        );
      }

      // Validar contraseña estrictamente contra la credencial propia de la cuenta de Cliente.
      // Si el cliente restableció su contraseña vía correo (y no comparte correo con otro rol), sincroniza su hash.
      if (foundClient.passwordHash) {
        const valid = await bcrypt.compare(parsed.data.password, foundClient.passwordHash);
        if (!valid) {
          const otherRoles = (await repo.findUsersByEmail(normalizedEmail)).filter(
            (u) => u.id !== foundClient.id
          );
          if (fbMatches && otherRoles.length === 0) {
            const refreshedHash = await bcrypt.hash(parsed.data.password, 10);
            await repo.updateUser(foundClient.id, { passwordHash: refreshedHash });
          } else {
            return NextResponse.json(
              {
                error: st(
                  locale,
                  'Correo o contraseña incorrectos.',
                  'Incorrect email or password.'
                ),
              },
              { status: 401 }
            );
          }
        }
      } else if (!fbMatches) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Correo o contraseña incorrectos.',
              'Incorrect email or password.'
            ),
          },
          { status: 401 }
        );
      }

      const isClientVerified =
        isAutoVerifiedAuthProvider(foundClient.authProvider) ||
        foundClient.emailVerified === true ||
        (fbMatches && Boolean(verifiedFb?.emailVerified));

      if (!isClientVerified) {
        return NextResponse.json(
          {
            code: 'EMAIL_NOT_VERIFIED',
            email: foundClient.email,
            error: st(
              locale,
              'Correo no verificado. Ingresa el PIN de 6 dígitos enviado a tu correo antes de ingresar.',
              'Email not verified. Enter the 6-digit PIN sent to your email before signing in.'
            ),
          },
          { status: 403 }
        );
      }

      if (!foundClient.emailVerified) {
        const updated = await repo.updateUser(foundClient.id, { emailVerified: true });
        userProfile = stripSecret(updated ?? { ...foundClient, emailVerified: true });
      } else {
        userProfile = stripSecret(foundClient);
      }
    }

    const keepSignedIn = parsed.data.keepSignedIn !== false;
    const token = await signSessionToken(userProfile, { keepSignedIn });
    const response = NextResponse.json({ user: userProfile, keepSignedIn });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(keepSignedIn)
    );
    if (shouldClearPendingCookie) {
      response.cookies.delete(PENDING_REG_COOKIE_NAME);
    }
    return response;
  } catch (error) {
    console.error('[POST /api/auth/login]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo iniciar sesión. Intenta nuevamente.',
          'Could not sign in. Please try again.'
        ),
      },
      { status: 500 }
    );
  }
}

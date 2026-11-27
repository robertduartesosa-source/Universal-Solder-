import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { deleteUserFromFirebaseAuth } from '@/lib/firebase-admin';

const updateAccountSchema = z.object({
  isActive: z.boolean().optional(),
  specialty: z.string().max(120).optional(),
  name: z.string().min(2).max(120).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!isVerifiedMasterSession(session)) {
      return NextResponse.json(
        { error: 'Solo el Admin Máster verificado puede modificar usuarios y técnicos.' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Parámetros inválidos.' }, { status: 400 });
    }

    const repo = await getRepository();
    const target = await repo.findUserById(id);
    if (!target || target.role === 'MASTER_ADMIN') {
      return NextResponse.json({ error: 'Cuenta no encontrada.' }, { status: 404 });
    }

    const updated = await repo.updateUser(id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: 'No se pudo actualizar.' }, { status: 500 });
    }

    const { passwordHash: _p, pinHash: _pin, pinEncrypted: _pinEnc, ...safe } = updated;
    void _p;
    void _pin;
    void _pinEnc;
    return NextResponse.json({ user: safe });
  } catch (error) {
    console.error('[PATCH /api/master-admin/technicians/[id]]', error);
    return NextResponse.json(
      { error: 'Error al actualizar la cuenta.' },
      { status: 500 }
    );
  }
}

/**
 * Elimina permanentemente un Técnico o Usuario (Cliente) tanto de Firebase Authentication
 * (vía Firebase Admin SDK) como de Cloud Firestore, revocando todo acceso de inmediato.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!isVerifiedMasterSession(session)) {
      return NextResponse.json(
        { error: 'Solo el Admin Máster verificado puede eliminar técnicos o usuarios.' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const repo = await getRepository();
    const target = await repo.findUserById(id);

    if (!target) {
      return NextResponse.json({ error: 'Usuario o técnico no encontrado.' }, { status: 404 });
    }

    if (target.role === 'MASTER_ADMIN') {
      return NextResponse.json(
        { error: 'No se puede eliminar la cuenta del Admin Máster.' },
        { status: 400 }
      );
    }

    // 1. Verificar si existen otros perfiles con roles distintos usando el mismo correo (ej. un técnico que también es cliente)
    const otherRoleProfiles = target.email?.trim()
      ? (await repo.findUsersByEmail(target.email)).filter((u) => u.id !== target.id)
      : [];

    // Eliminar de Firebase Authentication solo si no queda ningún otro rol activo compartiendo ese correo
    const hasAuthAccount = Boolean(target.firebaseUid || target.email?.trim());
    const authResult =
      hasAuthAccount && otherRoleProfiles.length === 0
        ? await deleteUserFromFirebaseAuth({
            uid: target.firebaseUid || target.id,
            email: target.email?.trim() || undefined,
          })
        : { deleted: true, alreadyMissing: otherRoleProfiles.length > 0 };

    // 2. Eliminar documento del usuario/técnico en Cloud Firestore
    const firestoreDeleted = await repo.deleteUser(id);
    if (!firestoreDeleted) {
      return NextResponse.json(
        { error: 'No se pudo eliminar la cuenta.' },
        { status: 500 }
      );
    }

    const roleLabel = target.role === 'TECHNICIAN' ? 'Técnico' : 'Usuario';
    const emailSuffix = target.email?.trim() ? ` (${target.email})` : '';
    const message = `${roleLabel} ${target.name}${emailSuffix} eliminado permanentemente y todo su acceso ha sido revocado.`;

    return NextResponse.json({
      ok: true,
      deletedId: id,
      deletedRole: target.role,
      deletedName: target.name,
      firestoreDeleted: true,
      firebaseAuthDeleted: authResult.deleted,
      message,
    });
  } catch (error) {
    console.error('[DELETE /api/master-admin/technicians/[id]]', error);
    return NextResponse.json(
      { error: 'Error al eliminar la cuenta. Intenta nuevamente.' },
      { status: 500 }
    );
  }
}

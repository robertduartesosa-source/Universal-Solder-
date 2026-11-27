import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const patchAppointmentSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED']),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        { error: st(locale, 'Debes iniciar sesión.', 'You must sign in.') },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: st(locale, 'Estado de cita inválido.', 'Invalid appointment status.') },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const allMine = await repo.listMaintenanceAppointments(
      isVerifiedMasterSession(session) ? undefined : { userId: session.userId }
    );
    const target = allMine.find((a) => a.id === id);
    if (!target) {
      return NextResponse.json(
        { error: st(locale, 'Cita no encontrada.', 'Appointment not found.') },
        { status: 404 }
      );
    }

    if (!isVerifiedMasterSession(session) && parsed.data.status !== 'CANCELLED') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster puede confirmar o completar citas.',
            'Only the Master Admin can confirm or complete appointments.'
          ),
        },
        { status: 403 }
      );
    }

    const updated = await repo.updateMaintenanceAppointmentStatus({
      id,
      status: parsed.data.status,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        { error: st(locale, 'Cita no encontrada.', 'Appointment not found.') },
        { status: 404 }
      );
    }

    return NextResponse.json({ appointment: updated });
  } catch (error) {
    console.error('[PATCH /api/maintenance-appointments/[id]]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar la cita de mantenimiento.',
          'Could not update maintenance appointment.'
        ),
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede eliminar notificaciones de citas.',
            'Only the verified Master Admin can delete appointment notifications.'
          ),
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const repo = await getRepository();
    const deleted = await repo.deleteMaintenanceAppointment(id);
    if (!deleted) {
      return NextResponse.json(
        { error: st(locale, 'Cita no encontrada.', 'Appointment not found.') },
        { status: 404 }
      );
    }

    return NextResponse.json({
      deleted: true,
      message: st(
        locale,
        'Notificación de cita eliminada de la bandeja.',
        'Appointment notification deleted from inbox.'
      ),
    });
  } catch (error) {
    console.error('[DELETE /api/maintenance-appointments/[id]]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo eliminar la notificación de cita.',
          'Could not delete appointment notification.'
        ),
      },
      { status: 500 }
    );
  }
}

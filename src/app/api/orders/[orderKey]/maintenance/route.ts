import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { addDaysToDateInput, extractDateOnly } from '@/lib/maintenance';

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  intervalDays: z.number().int().min(0).max(1095).optional(),
  scheduledFor: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(400).optional(),
  markCompleted: z.boolean().optional(),
  resetNotification: z.boolean().optional(),
});

/**
 * Permite al Técnico asignado o al Admin Máster activar, personalizar o desactivar
 * el aviso de mantenimiento general para una orden específica.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo técnicos autorizados o el Admin Máster pueden configurar el aviso de mantenimiento.',
            'Only authorized technicians or Master Admin can configure maintenance alerts.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = maintenanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Parámetros de mantenimiento inválidos.',
            'Invalid maintenance parameters.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `Orden "${orderKey}" no encontrada.`,
            `Order "${orderKey}" not found.`
          ),
        },
        { status: 404 }
      );
    }

    if (
      session.role === 'TECHNICIAN' &&
      existing.assignedTechnicianId &&
      existing.assignedTechnicianId !== session.userId
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No puedes modificar esta orden porque está asignada a otro técnico.',
            'You cannot modify this order because it is assigned to another technician.'
          ),
        },
        { status: 403 }
      );
    }

    const intervalDays = parsed.data.intervalDays ?? existing.maintenanceAlert?.intervalDays ?? 180;
    const scheduledFor =
      extractDateOnly(parsed.data.scheduledFor) || addDaysToDateInput(intervalDays);

    const updated = await repo.updateOrderMaintenance({
      orderKey: existing.orderNumber,
      enabled: parsed.data.enabled,
      intervalDays,
      scheduledFor,
      notes: parsed.data.notes,
      markCompleted: parsed.data.markCompleted,
      resetNotification: parsed.data.resetNotification,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `Orden "${orderKey}" no encontrada.`,
            `Order "${orderKey}" not found.`
          ),
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      order: updated,
      message: !parsed.data.enabled
        ? st(
            locale,
            'Aviso de mantenimiento general desactivado para esta orden.',
            'General maintenance alert disabled for this order.'
          )
        : parsed.data.markCompleted
          ? st(
              locale,
              'Mantenimiento general marcado como completado.',
              'General maintenance marked as completed.'
            )
          : st(
              locale,
              `Aviso de mantenimiento general activado para el ${scheduledFor}.`,
              `General maintenance alert scheduled for ${scheduledFor}.`
            ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/maintenance]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar el aviso de mantenimiento.',
          'Could not update maintenance alert.'
        ),
      },
      { status: 500 }
    );
  }
}

/**
 * Elimina la notificación / aviso de mantenimiento de una orden desde la bandeja del Admin Máster.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo personal autorizado puede eliminar notificaciones de mantenimiento.',
            'Only authorized staff can delete maintenance notifications.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `Orden "${orderKey}" no encontrada.`,
            `Order "${orderKey}" not found.`
          ),
        },
        { status: 404 }
      );
    }

    if (
      session.role === 'TECHNICIAN' &&
      existing.assignedTechnicianId &&
      existing.assignedTechnicianId !== session.userId
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No puedes modificar esta orden porque está asignada a otro técnico.',
            'You cannot modify this order because it is assigned to another technician.'
          ),
        },
        { status: 403 }
      );
    }

    const updated = await repo.updateOrderMaintenance({
      orderKey: existing.orderNumber,
      enabled: false,
      intervalDays: existing.maintenanceAlert?.intervalDays ?? 0,
      scheduledFor: existing.maintenanceAlert?.scheduledFor || addDaysToDateInput(0),
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json({
      order: updated,
      deleted: true,
      message: st(
        locale,
        `Notificación de mantenimiento de la orden ${existing.orderNumber} eliminada.`,
        `Maintenance notification for order ${existing.orderNumber} deleted.`
      ),
    });
  } catch (error) {
    console.error('[DELETE /api/orders/[orderKey]/maintenance]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo eliminar la notificación de mantenimiento.',
          'Could not delete maintenance notification.'
        ),
      },
      { status: 500 }
    );
  }
}

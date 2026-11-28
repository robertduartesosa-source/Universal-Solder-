import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import {
  diffDaysFromToday,
  formatMaintenanceDate,
  formatMaintenanceInterval,
  isOrderFinalized,
} from '@/lib/maintenance';
import type { RepairOrder } from '@/types/snapfix';

const recurringSchema = z.object({
  recurringEnabled: z.boolean(),
});

/**
 * Permite al cliente dueño de la orden (o personal del taller) activar o desactivar
 * el Mantenimiento Recurrente respetando exactamente el intervalo definido por el
 * técnico desde la primera vez. Si la fecha ya se cumplió al activarlo, genera de
 * inmediato la nueva orden recurrente en la cola global del taller.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes iniciar sesión para configurar el mantenimiento recurrente.',
            'You must sign in to configure recurring maintenance.'
          ),
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = recurringSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solicitud de mantenimiento recurrente inválida.',
            'Invalid recurring maintenance request.'
          ),
        },
        { status: 400 }
      );
    }

    const { orderKey } = await context.params;
    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    const sessionEmail = session.email.trim().toLowerCase();
    const isOwner =
      existing.userId === session.userId ||
      (Boolean(sessionEmail) &&
        existing.customerEmail.trim().toLowerCase() === sessionEmail);
    if (!isStaffRole(session.role) && !isOwner) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo puedes activar mantenimiento recurrente en tus propias órdenes.',
            'You can only enable recurring maintenance on your own orders.'
          ),
        },
        { status: 403 }
      );
    }

    if (!isOrderFinalized(existing)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El mantenimiento recurrente solo puede activarse cuando la orden esté finalizada.',
            'Recurring maintenance can only be enabled once the order is finalized.'
          ),
        },
        { status: 400 }
      );
    }

    if (!existing.maintenanceAlert || !existing.maintenanceAlert.enabled) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El mantenimiento recurrente solo está disponible en dispositivos donde el técnico estipuló que requieren mantenimiento.',
            'Recurring maintenance is only available for devices where the technician stipulated maintenance is required.'
          ),
        },
        { status: 400 }
      );
    }

    const updated = await repo.setOrderRecurringMaintenance({
      orderKey: existing.orderNumber,
      recurringEnabled: parsed.data.recurringEnabled,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated || !updated.maintenanceAlert) {
      return NextResponse.json(
        { error: st(locale, 'No se pudo actualizar la orden.', 'Could not update order.') },
        { status: 500 }
      );
    }

    let spawnedOrder: RepairOrder | null = null;
    let finalParentOrder: RepairOrder = updated;

    if (
      parsed.data.recurringEnabled &&
      !updated.maintenanceAlert.spawnedOrderNumber &&
      !updated.maintenanceAlert.appointmentId &&
      !updated.maintenanceAlert.completedAt &&
      diffDaysFromToday(updated.maintenanceAlert.scheduledFor) <= 0
    ) {
      spawnedOrder = await repo.spawnRecurringMaintenanceOrder({
        sourceOrderKey: updated.orderNumber,
        recurringEnabled: true,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });
      const reloaded = await repo.findOrderByKey(updated.orderNumber);
      if (reloaded) finalParentOrder = reloaded;
    }

    const intervalDays =
      finalParentOrder.maintenanceAlert?.originalIntervalDays ??
      finalParentOrder.maintenanceAlert?.intervalDays ??
      180;
    const intervalLabel = formatMaintenanceInterval(intervalDays, locale);
    const scheduledLabel = formatMaintenanceDate(
      finalParentOrder.maintenanceAlert?.scheduledFor,
      locale
    );

    return NextResponse.json({
      order: finalParentOrder,
      spawnedOrder,
      message: !parsed.data.recurringEnabled
        ? st(
            locale,
            'Mantenimiento recurrente desactivado para esta orden.',
            'Recurring maintenance disabled for this order.'
          )
        : spawnedOrder
          ? st(
              locale,
              `¡Mantenimiento recurrente activado (${intervalLabel})! Se creó la orden ${spawnedOrder.orderNumber} en la cola global del taller con la información de tu equipo.`,
              `Recurring maintenance enabled (${intervalLabel})! Order ${spawnedOrder.orderNumber} was created in the global workshop queue with your device information.`
            )
          : st(
              locale,
              `Mantenimiento recurrente activado (${intervalLabel}). Se generará automáticamente el ${scheduledLabel} según el tiempo definido por tu técnico.`,
              `Recurring maintenance enabled (${intervalLabel}). It will automatically activate on ${scheduledLabel} based on your technician's schedule.`
            ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/recurring-maintenance]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar el mantenimiento recurrente.',
          'Could not update recurring maintenance.'
        ),
      },
      { status: 500 }
    );
  }
}

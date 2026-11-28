import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const localPickupActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('TECHNICIAN_QUOTE_ACCEPT'),
    feeUsd: z.number().min(0).max(5000),
    technicianNotes: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal('TECHNICIAN_DEVICE_PICKED_UP'),
  }),
  z.object({
    action: z.literal('TECHNICIAN_UNDO_DEVICE_PICKED_UP'),
  }),
  z.object({
    action: z.literal('CLIENT_ACCEPT'),
  }),
  z.object({
    action: z.literal('CLIENT_DECLINE'),
  }),
]);

/**
 * Gestiona el acuerdo mutuo de precio de Recogida y Entrega Local:
 * 1) El técnico (o Admin Máster) revisa ambas direcciones del cliente, establece la tarifa y acepta.
 * 2) El cliente revisa la tarifa establecida por el técnico y acepta (o rechaza para cambiar método/direcciones).
 * 3) Solo cuando AMBOS han aceptado (`MUTUALLY_ACCEPTED`) se desbloquea el siguiente paso (Llave Maestra).
 */
export async function POST(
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
            'Debes iniciar sesión para gestionar el servicio de Recogida y Entrega Local.',
            'You must sign in to manage Local Pickup & Delivery.'
          ),
        },
        { status: 401 }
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

    if (existing.fulfillmentMethod !== 'LOCAL_PICKUP' || !existing.localPickup) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden no tiene una solicitud activa de Recogida y Entrega Local.',
            'This order does not have an active Local Pickup & Delivery request.'
          ),
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = localPickupActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Datos inválidos para la tarifa o decisión de Recogida y Entrega Local.',
            'Invalid data for Local Pickup & Delivery fee or decision.'
          ),
        },
        { status: 400 }
      );
    }

    const isStaff = isStaffRole(session.role);

    if (parsed.data.action === 'TECHNICIAN_QUOTE_ACCEPT') {
      if (!isStaff) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Solo el técnico asignado o el Admin Máster puede establecer la tarifa de recogida y entrega.',
              'Only the assigned technician or Master Admin can set the pickup and delivery fee.'
            ),
          },
          { status: 403 }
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
              'Esta orden pertenece a otro técnico.',
              'This order is assigned to another technician.'
            ),
          },
          { status: 403 }
        );
      }

      const updated = await repo.setLocalPickupTechnicianQuote({
        orderKey: existing.orderNumber,
        feeUsd: parsed.data.feeUsd,
        technicianNotes: parsed.data.technicianNotes,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });

      if (!updated) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se pudo guardar la tarifa de recogida y entrega.',
              'Could not save the pickup and delivery fee.'
            ),
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        order: updated,
        message: st(
          locale,
          `Tarifa de Recogida y Entrega Local establecida en $${updated.localPickup?.feeUsd ?? 0} USD y aceptada por el taller. Esperando aceptación del cliente.`,
          `Local Pickup & Delivery fee set to $${updated.localPickup?.feeUsd ?? 0} USD and accepted by the workshop. Awaiting client acceptance.`
        ),
      });
    }

    if (
      parsed.data.action === 'TECHNICIAN_DEVICE_PICKED_UP' ||
      parsed.data.action === 'TECHNICIAN_UNDO_DEVICE_PICKED_UP'
    ) {
      const isCollected = parsed.data.action === 'TECHNICIAN_DEVICE_PICKED_UP';
      if (!isStaff) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Solo el técnico asignado o el Admin Máster puede actualizar el estado de recolección.',
              'Only the assigned technician or Master Admin can update pickup status.'
            ),
          },
          { status: 403 }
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
              'Esta orden pertenece a otro técnico.',
              'This order is assigned to another technician.'
            ),
          },
          { status: 403 }
        );
      }

      if (isCollected && existing.localPickup.status !== 'MUTUALLY_ACCEPTED') {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Primero debe confirmarse la tarifa de recogida por ambas partes.',
              'The pickup fee must be mutually accepted first.'
            ),
          },
          { status: 400 }
        );
      }

      const updated = await repo.markLocalPickupDeviceCollected({
        orderKey: existing.orderNumber,
        collected: isCollected,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });

      if (!updated) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se pudo actualizar el estado de recolección del dispositivo.',
              'Could not update device pickup status.'
            ),
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        order: updated,
        message: isCollected
          ? st(
              locale,
              '¡Dispositivo recogido! En camino de regreso al taller UniversSolder.',
              'Device picked up! Now returning to the UniversSolder workshop.'
            )
          : st(
              locale,
              'Regresado al paso anterior: Ida a recoger (Taller → Casa del cliente).',
              'Returned to previous step: Outbound pickup (Workshop → Client home).'
            ),
      });
    }

    // Acciones del cliente (CLIENT_ACCEPT / CLIENT_DECLINE)
    const sessionEmail = session.email.trim().toLowerCase();
    const isOwner =
      existing.userId === session.userId ||
      (Boolean(sessionEmail) &&
        existing.customerEmail.trim().toLowerCase() === sessionEmail);
    if (!isStaff && !isOwner) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el propietario de la orden puede aceptar o rechazar la tarifa de recogida y entrega.',
            'Only the order owner can accept or decline the pickup and delivery fee.'
          ),
        },
        { status: 403 }
      );
    }

    if (parsed.data.action === 'CLIENT_ACCEPT') {
      if (
        !existing.localPickup.technicianAccepted ||
        existing.localPickup.feeUsd === undefined
      ) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'El técnico todavía debe establecer y aceptar la tarifa de recogida y entrega antes de que puedas confirmar.',
              'The technician must set and accept the pickup and delivery fee before you can confirm.'
            ),
          },
          { status: 400 }
        );
      }

      const updated = await repo.respondToLocalPickupQuote({
        orderKey: existing.orderNumber,
        decision: 'ACCEPT',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });

      if (!updated) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se pudo confirmar el acuerdo de recogida y entrega.',
              'Could not confirm the pickup and delivery agreement.'
            ),
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        order: updated,
        message: st(
          locale,
          `¡Acuerdo confirmado por ambas partes! Recogida y entrega local aprobada ($${updated.localPickup?.feeUsd ?? 0} USD).`,
          `Mutual agreement confirmed! Local pickup and delivery approved ($${updated.localPickup?.feeUsd ?? 0} USD).`
        ),
      });
    }

    // CLIENT_DECLINE
    const updated = await repo.respondToLocalPickupQuote({
      orderKey: existing.orderNumber,
      decision: 'DECLINE',
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json({
      order: updated,
      message: st(
        locale,
        'Rechazaste la tarifa de recogida y entrega local. Puedes ajustar tus direcciones o seleccionar otro método de entrega.',
        'You declined the local pickup and delivery fee. You can adjust your addresses or choose another delivery method.'
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/local-pickup]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'Error al procesar la solicitud de Recogida y Entrega Local.',
          'Failed to process Local Pickup & Delivery request.'
        ),
      },
      { status: 500 }
    );
  }
}

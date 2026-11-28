import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { hasDeviceReachedWorkshop } from '@/lib/warranty';

const upsTrackingSchema = z.union([
  z.object({
    clear: z.literal(true),
  }),
  z.object({
    trackingNumber: z
      .string()
      .trim()
      .min(6)
      .max(40)
      .regex(/^[A-Za-z0-9\- ]+$/),
  }),
]);

/**
 * Permite al cliente registrar el número de rastreo UPS una vez enviado el paquete.
 * Al registrarlo, el envío queda marcado como enviado y se bloquea el cambio de método de entrega.
 * El personal del taller también puede restablecerlo si el cliente ingresó un código incorrecto.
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
            'Debes iniciar sesión para registrar el número de rastreo UPS.',
            'You must sign in to submit the UPS tracking number.'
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

    const isStaff = isStaffRole(session.role);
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
            'Solo el propietario de la orden puede registrar el número de rastreo UPS.',
            'Only the order owner can submit the UPS tracking number.'
          ),
        },
        { status: 403 }
      );
    }

    if (
      session.role === 'TECHNICIAN' &&
      !isOwner &&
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

    if (existing.fulfillmentMethod !== 'UPS_SHIPPING') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden no está configurada con Envío Nacional UPS.',
            'This order is not set to UPS Shipping.'
          ),
        },
        { status: 400 }
      );
    }

    if (existing.archived || existing.deliveryConfirmation?.confirmed) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden ya fue finalizada o archivada.',
            'This order is already completed or archived.'
          ),
        },
        { status: 400 }
      );
    }

    if (hasDeviceReachedWorkshop(existing)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu paquete ya fue recibido en el taller.',
            'Your package has already been received at the workshop.'
          ),
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = upsTrackingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa un número de rastreo UPS válido (mínimo 6 caracteres alfanuméricos).',
            'Enter a valid UPS tracking number (at least 6 alphanumeric characters).'
          ),
        },
        { status: 400 }
      );
    }

    if ('clear' in parsed.data) {
      if (!isStaff) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Solo el taller puede restablecer un número de rastreo ya enviado.',
              'Only workshop staff can reset a submitted tracking number.'
            ),
          },
          { status: 403 }
        );
      }
      const cleared = await repo.submitUpsTrackingNumber({
        orderKey: existing.orderNumber,
        trackingNumber: null,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });
      return NextResponse.json({
        order: cleared,
        message: st(
          locale,
          'Número de rastreo UPS restablecido. El cliente puede actualizar el envío o cambiar el método de entrega.',
          'UPS tracking number cleared. The client can update tracking or change the delivery method.'
        ),
      });
    }

    const updated = await repo.submitUpsTrackingNumber({
      orderKey: existing.orderNumber,
      trackingNumber: parsed.data.trackingNumber,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    return NextResponse.json({
      order: updated,
      message: st(
        locale,
        `¡Número de rastreo UPS (${updated.upsDispatch?.trackingNumber}) registrado! Tu paquete ahora figura como enviado rumbo al taller.`,
        `UPS tracking number (${updated.upsDispatch?.trackingNumber}) recorded! Your package is now marked as shipped to the workshop.`
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/ups-tracking]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo registrar el número de rastreo UPS.',
          'Could not submit the UPS tracking number.'
        ),
      },
      { status: 500 }
    );
  }
}

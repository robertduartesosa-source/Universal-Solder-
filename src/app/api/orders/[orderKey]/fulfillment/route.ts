import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { hasDeviceReachedWorkshop } from '@/lib/warranty';

const addressSchema = z.object({
  streetAddress: z.string().min(3),
  city: z.string().min(2),
  state: z.string().min(2).max(20),
  zipCode: z.string().min(4).max(12),
});

const localAddressSchema = addressSchema.extend({
  referenceNotes: z.string().max(240).optional(),
});

const fulfillmentSchema = z.object({
  fulfillmentMethod: z.enum(['UPS_SHIPPING', 'LOCAL_PICKUP', 'OMAHA_DROPOFF']),
  customerName: z.string().min(2).optional(),
  customerEmail: z.string().email().optional(),
  customerPhone: z.string().optional(),
  shippingAddress: addressSchema.optional(),
  localPickup: z
    .object({
      pickupAddress: localAddressSchema,
      deliveryAddress: localAddressSchema,
      sameAddress: z.boolean().optional(),
    })
    .optional(),
});

/**
 * Confirma el método de entrega / envío (UPS, Retiro/Entrega Local o Visita en Taller)
 * después de que el cliente aceptó la evaluación y el precio final del técnico.
 *
 * Para LOCAL_PICKUP, guarda ambas direcciones (recogida y entrega) en estado
 * AWAITING_TECH_QUOTE para que el técnico establezca la tarifa y ambos acepten
 * antes de avanzar al Paso 4.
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
            'Debes iniciar sesión para confirmar el envío o entrega de tu equipo.',
            'You must sign in to confirm shipping or delivery for your device.'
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

    const isOwner =
      existing.userId === session.userId ||
      existing.customerEmail.trim().toLowerCase() === session.email.trim().toLowerCase();
    if (!isStaffRole(session.role) && !isOwner) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el propietario de la orden puede confirmar la entrega.',
            'Only the order owner can confirm delivery details.'
          ),
        },
        { status: 403 }
      );
    }

    if (existing.evaluationStatus === 'PENDING_EVALUATION') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu orden aún está siendo evaluada por nuestros técnicos. Espera a que se apruebe la evaluación.',
            'Your order is still being evaluated by our technicians. Please wait until evaluation is approved.'
          ),
        },
        { status: 400 }
      );
    }

    if (existing.evaluationStatus === 'CLIENT_REJECTED') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta oferta fue rechazada. Crea una nueva solicitud si deseas reparar el equipo.',
            'This offer was declined. Create a new request if you still want to repair the device.'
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
            'Esta orden ya fue finalizada o archivada y no permite cambiar el método de entrega.',
            'This order is already completed or archived and its delivery method can no longer be changed.'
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
            'Tu dispositivo ya ingresó al taller. Ya no es posible cambiar el método de entrega.',
            'Your device has already arrived at the workshop. The delivery method can no longer be changed.'
          ),
        },
        { status: 400 }
      );
    }

    if (
      existing.fulfillmentMethod === 'LOCAL_PICKUP' &&
      existing.localPickup?.devicePickedUp
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu dispositivo ya fue recogido por nuestro técnico rumbo al taller. Ya no es posible cambiar el método de entrega.',
            'Your device has already been picked up by our technician on the way to the workshop. The delivery method can no longer be changed.'
          ),
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = fulfillmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Completa todos los campos de dirección y entrega correctamente.',
            'Please complete all address and delivery fields properly.'
          ),
        },
        { status: 400 }
      );
    }

    if (
      parsed.data.fulfillmentMethod === 'UPS_SHIPPING' &&
      !parsed.data.shippingAddress
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa tu dirección completa para generar la etiqueta prepagada UPS.',
            'Enter your complete address to generate the prepaid UPS shipping label.'
          ),
        },
        { status: 400 }
      );
    }

    if (
      parsed.data.fulfillmentMethod === 'LOCAL_PICKUP' &&
      !parsed.data.localPickup
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes indicar tanto la dirección de recogida como la dirección de entrega para Retiro / Entrega Local.',
            'You must provide both the pickup address and the delivery address for Local Pickup & Delivery.'
          ),
        },
        { status: 400 }
      );
    }

    const updated = await repo.confirmOrderFulfillment({
      orderKey: existing.orderNumber,
      fulfillmentMethod: parsed.data.fulfillmentMethod,
      customerName: parsed.data.customerName,
      customerEmail: parsed.data.customerEmail,
      customerPhone: parsed.data.customerPhone,
      shippingAddress: parsed.data.shippingAddress,
      localPickup: parsed.data.localPickup,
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

    const awaitingLocalPickupAgreement =
      updated.fulfillmentMethod === 'LOCAL_PICKUP' &&
      updated.localPickup?.status !== 'MUTUALLY_ACCEPTED';

    return NextResponse.json({
      order: updated,
      awaitingLocalPickupAgreement,
      message: awaitingLocalPickupAgreement
        ? st(
            locale,
            '¡Direcciones de recogida y entrega enviadas! Tu técnico establecerá el precio del servicio local para que ambos lo acepten antes de continuar.',
            'Pickup and delivery addresses submitted! Your technician will set the local service fee so both of you can accept before continuing.'
          )
        : st(
            locale,
            `¡Entrega confirmada para la orden ${updated.orderNumber}! Tu llave maestra y etiqueta están listas.`,
            `Delivery confirmed for order ${updated.orderNumber}! Your master key and label are ready.`
          ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/fulfillment]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo confirmar la entrega de tu orden.',
          'Could not confirm delivery for your order.'
        ),
      },
      { status: 500 }
    );
  }
}

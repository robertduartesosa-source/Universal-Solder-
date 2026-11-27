import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const warrantyUpdateSchema = z.object({
  durationDays: z.number().int().min(0).max(1095),
  terms: z.string().max(400).optional(),
  activateNow: z.boolean().optional(),
  voided: z.boolean().optional(),
  paymentStatus: z.enum(['PENDING', 'PAID']).optional(),
  paymentMethod: z.string().max(80).optional(),
  amountUsd: z.number().positive().optional(),
});

/**
 * Permite al Admin Máster verificado establecer/actualizar la garantía estimada asignada
 * y el estado del recibo de pago de una orden específica.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede configurar la garantía y el recibo de pago.',
            'Only the verified Master Admin can configure warranty and payment receipt settings.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = warrantyUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            st(locale, 'Parámetros de garantía inválidos.', 'Invalid warranty parameters.'),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const updated = await repo.updateOrderWarranty({
      orderKey: decodeURIComponent(orderKey),
      durationDays: parsed.data.durationDays,
      terms: parsed.data.terms,
      activateNow: parsed.data.activateNow,
      voided: parsed.data.voided,
      paymentStatus: parsed.data.paymentStatus,
      paymentMethod: parsed.data.paymentMethod,
      amountUsd: parsed.data.amountUsd,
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
      message: st(
        locale,
        `Garantía asignada (${updated.warranty?.durationDays ?? parsed.data.durationDays} días · ${updated.warranty?.warrantyCode}) y recibo de pago actualizados.`,
        `Assigned warranty (${updated.warranty?.durationDays ?? parsed.data.durationDays} days · ${updated.warranty?.warrantyCode}) and payment receipt updated.`
      ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/warranty]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar la garantía de la orden.',
          'Could not update order warranty.'
        ),
      },
      { status: 500 }
    );
  }
}

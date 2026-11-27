import { NextResponse } from 'next/server';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

/**
 * Permite a un Técnico autenticado o al Admin Máster reclamar una orden que se
 * encuentra en estado Disponible. Si ya fue reclamada o asignada, responde 409 Conflict.
 */
export async function POST(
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
            'Solo personal técnico o Admin Máster autorizado puede reclamar órdenes disponibles.',
            'Only authorized technicians or Master Admin can claim available orders.'
          ),
        },
        { status: 403 }
      );
    }

    if (session.emailVerified === false) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes verificar tu correo electrónico antes de reclamar órdenes.',
            'You must verify your email address before claiming orders.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const repo = await getRepository();

    const result = await repo.assignOrderToTechnician({
      orderKey: decodeURIComponent(orderKey),
      technicianId: session.userId,
      technicianName: session.name,
      action: 'CLAIM',
      onlyIfAvailable: true,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!result.order) {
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

    if (result.alreadyClaimed) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden ya fue reclamada por otro técnico y ya no está disponible.',
            'This order has already been claimed by another technician and is no longer available.'
          ),
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      order: result.order,
      message: st(
        locale,
        `¡Orden ${result.order.orderNumber} reclamada! Ahora es exclusiva de tu cola de trabajo.`,
        `Order ${result.order.orderNumber} claimed! It is now exclusively in your work queue.`
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/claim]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo reclamar la orden. Intenta nuevamente.',
          'Could not claim order. Please try again.'
        ),
      },
      { status: 500 }
    );
  }
}

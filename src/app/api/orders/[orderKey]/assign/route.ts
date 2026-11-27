import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const assignSchema = z.object({
  technicianId: z.string().trim().min(1).nullable(),
});

/**
 * Asigna (o desasigna) una orden específica a un técnico registrado en el taller.
 * Acceso EXCLUSIVO para el Admin Máster verificado.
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
            'Solo el Admin Máster verificado puede asignar órdenes a técnicos.',
            'Only the verified Master Admin can assign orders to technicians.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = assignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Parámetros inválidos para asignar técnico.',
            'Invalid technician assignment parameters.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    let technicianName: string | undefined;

    if (parsed.data.technicianId) {
      const tech = await repo.findUserById(parsed.data.technicianId);
      if (!tech || tech.role !== 'TECHNICIAN') {
        return NextResponse.json(
          {
            error: st(
              locale,
              'El técnico seleccionado no existe en el registro.',
              'The selected technician does not exist.'
            ),
          },
          { status: 404 }
        );
      }
      if (tech.isActive === false) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No se puede asignar una orden a un técnico suspendido.',
              'Cannot assign an order to a suspended technician.'
            ),
          },
          { status: 400 }
        );
      }
      technicianName = tech.name;
    }

    const result = await repo.assignOrderToTechnician({
      orderKey: decodeURIComponent(orderKey),
      technicianId: parsed.data.technicianId,
      technicianName,
      action: parsed.data.technicianId ? 'ASSIGN' : 'UNASSIGN',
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

    return NextResponse.json({
      order: result.order,
      message: parsed.data.technicianId
        ? st(
            locale,
            `Orden ${result.order.orderNumber} marcada como Reclamada y asignada exclusivamente a ${technicianName}.`,
            `Order ${result.order.orderNumber} marked as Claimed and assigned exclusively to ${technicianName}.`
          )
        : st(
            locale,
            `Orden ${result.order.orderNumber} desasignada y marcada como Disponible.`,
            `Order ${result.order.orderNumber} unassigned and marked as Available.`
          ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/assign]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar la asignación de la orden.',
          'Could not update order assignment.'
        ),
      },
      { status: 500 }
    );
  }
}

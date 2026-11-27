import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const summarySchema = z.object({
  summary: z.string().max(2000),
});

/**
 * Permite al técnico asignado o al Admin Máster añadir o actualizar
 * el Resumen Técnico Final de la Reparación (opcional).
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
            'Solo personal técnico o Admin Máster autorizado puede editar el resumen técnico.',
            'Only authorized technicians or Master Admin can edit the technical summary.'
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
            'Esta orden pertenece a otro técnico.',
            'This order is assigned to another technician.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = summarySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'El resumen técnico es inválido o supera el límite permitido.',
            'The technical summary is invalid or exceeds the maximum length.'
          ),
        },
        { status: 400 }
      );
    }

    const updated = await repo.updateOrderFinalRepairSummary({
      orderKey: existing.orderNumber,
      summary: parsed.data.summary,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No se pudo guardar el resumen técnico.',
            'Could not save the technical summary.'
          ),
        },
        { status: 500 }
      );
    }

    const saved = Boolean(updated.finalRepairSummary);
    return NextResponse.json({
      order: updated,
      message: saved
        ? st(
            locale,
            'Resumen técnico de la reparación guardado correctamente.',
            'Technical repair summary saved successfully.'
          )
        : st(
            locale,
            'Resumen técnico eliminado.',
            'Technical summary cleared.'
          ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/repair-summary]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'Error al guardar el resumen técnico de la reparación.',
          'Failed to save technical repair summary.'
        ),
      },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { STAGE_INDEX_MAP } from '@/lib/stages';

const updateStageSchema = z.object({
  nextStage: z.enum([
    'ORDER_CREATED',
    'IN_TRANSIT_RECEIVED',
    'TECHNICAL_DIAGNOSIS',
    'AWAITING_APPROVAL',
    'REPAIR_COMPLETED_QA',
    'READY_OR_SHIPPED',
  ]),
  note: z.string().max(600).optional(),
  scannedVia: z
    .enum(['SYSTEM', 'BARCODE_SCANNER', 'CAMERA_SCAN', 'MANUAL'])
    .default('BARCODE_SCANNER'),
  finalPriceUsd: z.number().positive().optional(),
  technicianNotes: z.string().max(800).optional(),
});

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
            'Solo técnicos o administradores autorizados pueden avanzar etapas.',
            'Only authorized technicians or administrators can update repair stages.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = updateStageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            st(locale, 'Parámetros inválidos.', 'Invalid parameters.'),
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
            `No existe una orden asociada al código "${orderKey}".`,
            `No order found for code "${orderKey}".`
          ),
        },
        { status: 404 }
      );
    }

    if (session.role === 'TECHNICIAN') {
      if (!existing.assignedTechnicianId) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Esta orden está disponible. Reclámala primero para poder actualizar su estado.',
              'This order is available. Claim it first to update its status.'
            ),
          },
          { status: 403 }
        );
      }
      if (existing.assignedTechnicianId !== session.userId) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'No puedes modificar esta orden porque está reclamada/asignada a otro técnico.',
              'You cannot modify this order because it is claimed/assigned to another technician.'
            ),
          },
          { status: 403 }
        );
      }
    }

    // Requisito obligatorio al AVANZAR hacia Reparación completada / QA (5.ª etapa) o Listo para entrega:
    // el técnico debe haber subido ambas fotos ("Cómo se recibe" y "Cómo se entrega").
    // (No bloquea retroceder a un paso anterior.)
    const isAdvancingForward =
      (STAGE_INDEX_MAP[parsed.data.nextStage] ?? 0) >
      (STAGE_INDEX_MAP[existing.currentStage] ?? 0);
    if (
      isAdvancingForward &&
      (parsed.data.nextStage === 'REPAIR_COMPLETED_QA' ||
        parsed.data.nextStage === 'READY_OR_SHIPPED') &&
      (!existing.repairPhotos?.beforePhoto || !existing.repairPhotos?.afterPhoto)
    ) {
      const missingReceived = !existing.repairPhotos?.beforePhoto;
      const missingDelivered = !existing.repairPhotos?.afterPhoto;
      const errorMsg =
        missingReceived && missingDelivered
          ? st(
              locale,
              'Debes subir ambas fotografías ("Cómo se recibe" y "Cómo se entrega") antes de avanzar a la siguiente etapa.',
              'You must upload both photos ("How It Was Received" and "How It Is Delivered") before advancing to the next stage.'
            )
          : missingReceived
            ? st(
                locale,
                'Debes subir la fotografía "Cómo se recibe" antes de avanzar a la siguiente etapa.',
                'You must upload the "How It Was Received" photo before advancing to the next stage.'
              )
            : st(
                locale,
                'Debes subir la fotografía "Cómo se entrega" antes de avanzar a la siguiente etapa.',
                'You must upload the "How It Is Delivered" photo before advancing to the next stage.'
              );
      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    const updated = await repo.updateOrderStage({
      orderKey: existing.orderNumber,
      nextStage: parsed.data.nextStage,
      note: parsed.data.note,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      scannedVia: parsed.data.scannedVia,
      finalPriceUsd: parsed.data.finalPriceUsd,
      technicianNotes: parsed.data.technicianNotes,
    });

    if (!updated) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `No existe una orden asociada al código "${orderKey}".`,
            `No order found for code "${orderKey}".`
          ),
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      order: updated,
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/stage]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar la etapa de la orden.',
          'Could not update order stage.'
        ),
      },
      { status: 500 }
    );
  }
}

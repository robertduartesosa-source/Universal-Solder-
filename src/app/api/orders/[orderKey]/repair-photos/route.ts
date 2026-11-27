import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const photoDataUrl = z
  .string()
  .max(900_000)
  .refine((val) => val.startsWith('data:image/'), {
    message: 'Invalid image format',
  });

const repairPhotosSchema = z
  .object({
    beforePhoto: photoDataUrl.nullable().optional(),
    afterPhoto: photoDataUrl.nullable().optional(),
  })
  .refine(
    (val) => val.beforePhoto !== undefined || val.afterPhoto !== undefined,
    { message: 'At least one photo field is required' }
  );

/**
 * Permite al técnico asignado o al Admin Máster subir o actualizar
 * la foto del ANTES y la foto del DESPUÉS de la reparación del dispositivo.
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
            'Solo personal técnico o Admin Máster autorizado puede subir fotos de reparación.',
            'Only authorized technicians or Master Admin can upload repair photos.'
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
    const parsed = repairPhotosSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Formato o tamaño de imagen no válido. Intenta con otra fotografía.',
            'Invalid image format or size. Please try another photo.'
          ),
        },
        { status: 400 }
      );
    }

    const updated = await repo.updateOrderRepairPhotos({
      orderKey: existing.orderNumber,
      beforePhoto: parsed.data.beforePhoto,
      afterPhoto: parsed.data.afterPhoto,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'No se pudieron guardar las fotos de reparación.',
            'Could not save repair photos.'
          ),
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      order: updated,
      message: st(
        locale,
        'Fotografías "Cómo se recibe" y "Cómo se entrega" actualizadas correctamente.',
        '"How It Was Received" & "How It Is Delivered" photos updated successfully.'
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/repair-photos]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudieron guardar las fotos de reparación.',
          'Could not save repair photos.'
        ),
      },
      { status: 500 }
    );
  }
}

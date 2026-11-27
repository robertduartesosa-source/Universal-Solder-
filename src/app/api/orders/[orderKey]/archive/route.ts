import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getCurrentSession,
  isStaffRole,
  isVerifiedMasterSession,
} from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { verifyMasterAdminPin } from '@/lib/master-pin';

const archiveSchema = z.object({
  archived: z.boolean(),
  masterPin: z.string().trim().optional(),
});

/**
 * Archiva (o desarchiva) una orden:
 * - Al archivar: exige SIEMPRE el PIN único de 6 dígitos del Admin Máster.
 *   La orden desaparece de TODAS las colas activas del taller y admin, pero permanece
 *   guardada en la base de datos, visible en Archivadas del Admin Máster y SIEMPRE visible para el cliente.
 * - Solo el Admin Máster verificado puede desarchivar una orden.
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
            'Solo personal autorizado puede archivar órdenes.',
            'Only authorized staff can archive orders.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = archiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: st(locale, 'Solicitud de archivado inválida.', 'Invalid archive request.') },
        { status: 400 }
      );
    }

    if (parsed.data.archived) {
      const cleanedPin = (parsed.data.masterPin || '').replace(/\D/g, '');
      if (cleanedPin.length !== 6) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Ingresa el PIN único de 6 dígitos del Admin Máster para archivar esta orden.',
              'Enter the unique 6-digit Master Admin PIN to archive this order.'
            ),
          },
          { status: 400 }
        );
      }

      const pinCheck = await verifyMasterAdminPin(cleanedPin);
      if (!pinCheck.valid) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'PIN único de Admin Máster incorrecto. No se archivó la orden.',
              'Incorrect Master Admin PIN. Order was not archived.'
            ),
          },
          { status: 401 }
        );
      }
    }

    if (!parsed.data.archived && !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede restaurar órdenes archivadas.',
            'Only the verified Master Admin can restore archived orders.'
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
            'No puedes archivar una orden asignada a otro técnico.',
            'You cannot archive an order assigned to another technician.'
          ),
        },
        { status: 403 }
      );
    }

    const updated = await repo.setOrderArchived({
      orderKey: existing.orderNumber,
      archived: parsed.data.archived,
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
      message: parsed.data.archived
        ? st(
            locale,
            `Orden ${updated.orderNumber} archivada. Se movió a Archivadas del Admin Máster (sigue visible para el cliente).`,
            `Order ${updated.orderNumber} archived. Moved to Master Admin Archived section (remains visible to the client).`
          )
        : st(
            locale,
            `Orden ${updated.orderNumber} restaurada a la cola activa del taller.`,
            `Order ${updated.orderNumber} restored to the active workshop queue.`
          ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/archive]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo actualizar el estado de archivado.',
          'Could not update archive status.'
        ),
      },
      { status: 500 }
    );
  }
}

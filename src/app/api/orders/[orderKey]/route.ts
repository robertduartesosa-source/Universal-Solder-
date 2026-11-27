import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
};

const quoteDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const { orderKey } = await context.params;
    const { searchParams } = new URL(request.url);
    const workshopMode = searchParams.get('workshop') === '1';
    const sinceUpdatedAt = searchParams.get('since')?.trim() || '';
    const decodedKey = decodeURIComponent(orderKey);
    const warrantyScan = isWarrantyKey(normalizeOrderKey(decodedKey));

    const repo = await getRepository();
    const order = await repo.findOrderByKey(decodedKey);

    if (!order) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `No se encontró ninguna orden con la llave "${orderKey}".`,
            `No order found with key "${orderKey}".`
          ),
        },
        { status: 404 }
      );
    }

    // Las órdenes archivadas/recibidas desaparecen de las colas activas, pero al escanear
    // el código de barras o ingresar su número de orden siempre muestran toda su información.
    // Para órdenes activas (no archivadas) en modo taller sin escaneo de garantía,
    // se mantiene la exclusividad por técnico.
    if (workshopMode && !warrantyScan && !order.archived) {
      const session = await getCurrentSession();
      if (
        session?.role === 'TECHNICIAN' &&
        order.assignedTechnicianId &&
        order.assignedTechnicianId !== session.userId
      ) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Esta orden ya fue reclamada o asignada a otro técnico.',
              'This order has already been claimed or assigned to another technician.'
            ),
          },
          { status: 403 }
        );
      }
    }

    // Sincronización delta: si el cliente ya tiene esta versión exacta, devuelve <80 bytes
    // en lugar de retransmitir fotos base64 pesadas en cada refresco silencioso.
    if (sinceUpdatedAt && order.updatedAt === sinceUpdatedAt) {
      return NextResponse.json(
        {
          unchanged: true,
          updatedAt: order.updatedAt,
          lookupType: warrantyScan ? 'WARRANTY' : 'ORDER',
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        order,
        lookupType: warrantyScan ? 'WARRANTY' : 'ORDER',
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('[GET /api/orders/[orderKey]]', error);
    return NextResponse.json(
      { error: st(locale, 'Error al buscar la orden.', 'Failed to look up order.') },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = quoteDecisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: st(locale, 'Decisión de cotización inválida.', 'Invalid quote decision.') },
        { status: 400 }
      );
    }

    const session = await getCurrentSession();
    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    const updated = await repo.approveOrRejectQuote({
      orderKey: existing.orderNumber,
      decision: parsed.data.decision,
      actorId: session?.userId,
      actorName: session?.name || existing.customerName,
      actorRole: session?.role || 'CLIENT',
    });

    return NextResponse.json({ order: updated });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]]', error);
    return NextResponse.json(
      { error: st(locale, 'No se pudo registrar tu decisión.', 'Could not record your decision.') },
      { status: 500 }
    );
  }
}

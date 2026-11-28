import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const addCommentSchema = z.object({
  comment: z.string().trim().min(2).max(800),
});

/**
 * Permite a CUALQUIER técnico autenticado o administrador añadir comentarios extras
 * al historial de una orden (por ejemplo, tras atender una llamada de un cliente
 * consultando el estado de una orden asignada a otro técnico), sin alterar la etapa
 * ni ningún dato de la reparación.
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
            'Solo personal técnico o administradores autorizados pueden añadir comentarios al historial.',
            'Only authorized technicians or administrators can add comments to the order history.'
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
            'Debes verificar tu correo electrónico para añadir comentarios al historial.',
            'You must verify your email address to add history comments.'
          ),
        },
        { status: 403 }
      );
    }

    const { orderKey } = await context.params;
    const body = await request.json();
    const parsed = addCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Escribe un comentario válido (entre 2 y 800 caracteres).',
            'Please enter a valid comment (between 2 and 800 characters).'
          ),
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
            `Orden "${orderKey}" no encontrada.`,
            `Order "${orderKey}" not found.`
          ),
        },
        { status: 404 }
      );
    }

    const updated = await repo.addOrderHistoryComment({
      orderKey: existing.orderNumber,
      comment: parsed.data.comment,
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
        'Comentario extra añadido al historial de la orden.',
        'Extra comment added to the order history.'
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/comments]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo añadir el comentario al historial.',
          'Could not add the comment to the order history.'
        ),
      },
      { status: 500 }
    );
  }
}

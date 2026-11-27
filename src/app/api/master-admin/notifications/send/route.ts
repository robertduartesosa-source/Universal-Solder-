import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendMaintenanceNotificationEmail } from '@/lib/maintenance-mailer';

const sendSchema = z.object({
  orderNumber: z.string().trim().min(3),
});

/**
 * Envía el aviso de mantenimiento general al correo del cliente usando el
 * Correo de Publicidad configurado por el Admin Máster.
 */
export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede enviar avisos de mantenimiento.',
            'Only the verified Master Admin can send maintenance notices.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = sendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: st(locale, 'Número de orden inválido.', 'Invalid order number.') },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const [order, marketingConfig, workshopAddress] = await Promise.all([
      repo.findOrderByKey(parsed.data.orderNumber),
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);

    if (!order) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    if (!order.maintenanceAlert?.enabled) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden no tiene un aviso de mantenimiento activado por un técnico.',
            'This order does not have a technician-assigned maintenance alert enabled.'
          ),
        },
        { status: 400 }
      );
    }

    const { origin } = new URL(request.url);
    const configuredBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      process.env.APP_URL?.trim() ||
      origin;
    const result = await sendMaintenanceNotificationEmail({
      order,
      marketingConfig,
      workshopAddress,
      portalBaseUrl: configuredBaseUrl,
      locale,
    });

    if (!result.ok) {
      if (result.fromEmail) {
        await repo.recordMaintenanceEmailDispatch({
          orderKey: order.orderNumber,
          fromEmail: result.fromEmail,
          mode: result.mode,
          error: result.error,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
        });
      }
      return NextResponse.json(
        {
          error:
            result.error ||
            st(
              locale,
              'No se pudo enviar el correo de mantenimiento.',
              'Could not send maintenance email.'
            ),
          mailtoUrl: result.mailtoUrl,
        },
        { status: 400 }
      );
    }

    const updated = await repo.recordMaintenanceEmailDispatch({
      orderKey: order.orderNumber,
      fromEmail: result.fromEmail,
      mode: result.mode,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json({
      order: updated,
      deliveryMode: result.mode,
      fromEmail: result.fromEmail,
      mailtoUrl: result.mailtoUrl,
      message:
        result.mode === 'SMTP'
          ? st(
              locale,
              `Correo de mantenimiento enviado a ${order.customerEmail} desde ${result.fromEmail}.`,
              `Maintenance email sent to ${order.customerEmail} from ${result.fromEmail}.`
            )
          : st(
              locale,
              `Aviso registrado desde ${result.fromEmail} y visible en el portal del cliente. Agrega la contraseña de aplicación SMTP en Correo de Publicidad para envío automático directo, o usa el botón Abrir Correo.`,
              `Notice recorded from ${result.fromEmail} and live in the client portal. Add an SMTP App Password in Company Publicity Email for automatic direct dispatch, or click Open Mail.`
            ),
    });
  } catch (error) {
    console.error('[POST /api/master-admin/notifications/send]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'Error al procesar el envío del aviso de mantenimiento.',
          'Failed to dispatch maintenance email notice.'
        ),
      },
      { status: 500 }
    );
  }
}

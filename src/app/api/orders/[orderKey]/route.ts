import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  GUEST_QUOTE_COOKIE_NAME,
  getCurrentSession,
  isStaffRole,
  readGuestQuotesCookie,
  signGuestQuotesToken,
} from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import { sendBackgroundPushToStaff } from '@/lib/web-push-server';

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
      const normalizedDecoded = normalizeOrderKey(decodedKey);
      const guestCookie = await readGuestQuotesCookie();
      const hadGuestQuote = Boolean(
        guestCookie?.orderNumbers.some(
          (n) => normalizeOrderKey(n) === normalizedDecoded
        )
      );

      const notFoundRes = NextResponse.json(
        {
          code: 'ORDER_NOT_FOUND',
          deletedGuestQuote: hadGuestQuote,
          error: st(
            locale,
            `No se encontró ninguna orden con la llave "${orderKey}".`,
            `No order found with key "${orderKey}".`
          ),
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );

      if (hadGuestQuote && guestCookie) {
        const remaining = guestCookie.orderNumbers.filter(
          (n) => normalizeOrderKey(n) !== normalizedDecoded
        );
        if (remaining.length === 0) {
          notFoundRes.cookies.delete(GUEST_QUOTE_COOKIE_NAME);
        } else {
          const refreshedToken = await signGuestQuotesToken({
            guestId: guestCookie.guestId,
            orderNumbers: remaining,
          });
          notFoundRes.cookies.set(GUEST_QUOTE_COOKIE_NAME, refreshedToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 24 * 7,
          });
        }
      }

      return notFoundRes;
    }

    // Todos los técnicos y administradores pueden consultar cualquier orden (activa o archivada,
    // propia o asignada a otro técnico) al buscar su número o escanear su código para ayudar
    // a clientes que llamen preguntando por el estado. Los permisos de edición siguen restringidos
    // exclusivamente al técnico asignado o al Admin Máster en cada ruta de modificación.
    void workshopMode;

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
    const guestCookie = await readGuestQuotesCookie();
    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    const isGuestOrder = existing.userId.startsWith('guest_');
    const holdsGuestCookie = Boolean(
      guestCookie &&
        (guestCookie.orderNumbers.includes(existing.orderNumber) ||
          guestCookie.guestId === existing.userId)
    );

    if (parsed.data.decision === 'APPROVED') {
      // Al aceptar una cotización es OBLIGATORIO tener una cuenta real (Google, Teléfono o Correo)
      if (!session || session.authProvider === 'anonymous') {
        return NextResponse.json(
          {
            code: 'ACCOUNT_REQUIRED',
            error: st(
              locale,
              'Debes crear una cuenta o iniciar sesión para aceptar la cotización y elegir la forma de entrega.',
              'You must create an account or sign in to accept the quote and select a delivery method.'
            ),
          },
          { status: 401 }
        );
      }

      if (session.role === 'CLIENT' && !session.phoneVerified) {
        return NextResponse.json(
          {
            code: 'PHONE_NOT_VERIFIED',
            error: st(
              locale,
              'Debes verificar tu número de teléfono por SMS antes de aceptar la cotización.',
              'You must verify your phone number via SMS before accepting the quote.'
            ),
          },
          { status: 403 }
        );
      }

      const sessionEmail = session.email.trim().toLowerCase();
      const isExistingOwner =
        existing.userId === session.userId ||
        (Boolean(sessionEmail) &&
          existing.customerEmail.trim().toLowerCase() === sessionEmail);

      // Si la cotización se hizo como invitado (o antes de crear cuenta real), se transfiere al nuevo usuario
      const canClaimGuest =
        isGuestOrder && (holdsGuestCookie || !existing.customerEmail.trim());
      const canClaimAnonymousUpgrade =
        !isExistingOwner &&
        !isGuestOrder &&
        holdsGuestCookie &&
        existing.userId.startsWith('cli_') &&
        !existing.customerEmail.trim();

      if (!isStaffRole(session.role) && !isExistingOwner && !canClaimGuest && !canClaimAnonymousUpgrade) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Solo el propietario de esta cotización puede aceptarla.',
              'Only the owner of this quote can accept it.'
            ),
          },
          { status: 403 }
        );
      }

      const shouldTransferOwnership = canClaimGuest || canClaimAnonymousUpgrade;
      const updated = await repo.approveOrRejectQuote({
        orderKey: existing.orderNumber,
        decision: 'APPROVED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        claimOwner: shouldTransferOwnership
          ? {
              userId: session.userId,
              customerName: session.name,
              customerEmail: session.email,
              customerPhone: session.phone,
            }
          : undefined,
      });

      if (updated) {
        after(async () => {
          await sendBackgroundPushToStaff({
            title: `Cotización Aceptada · ${updated.orderNumber}`,
            body: `${updated.customerName} aceptó el presupuesto para ${updated.device.brand} ${updated.device.model}.`,
            url: `/admin?order=${encodeURIComponent(updated.orderNumber)}`,
            tag: `universsolder-approved-${updated.orderNumber}`,
            orderNumber: updated.orderNumber,
            kind: 'QUOTE_ACCEPTED',
          });
        });
      }

      const response = NextResponse.json({ order: updated });
      if (shouldTransferOwnership && guestCookie) {
        const remaining = guestCookie.orderNumbers.filter(
          (n) => n !== existing.orderNumber
        );
        if (remaining.length === 0) {
          response.cookies.delete(GUEST_QUOTE_COOKIE_NAME);
        } else {
          const refreshedToken = await signGuestQuotesToken({
            guestId: guestCookie.guestId,
            orderNumbers: remaining,
          });
          response.cookies.set(GUEST_QUOTE_COOKIE_NAME, refreshedToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 24 * 7,
          });
        }
      }
      return response;
    }

    // Rechazar oferta: permitido al propietario con sesión o al visitante que solicitó la cotización
    if (!session && !holdsGuestCookie && !isGuestOrder) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes iniciar sesión para responder a esta oferta.',
            'You must sign in to respond to this offer.'
          ),
        },
        { status: 401 }
      );
    }

    const updated = await repo.approveOrRejectQuote({
      orderKey: existing.orderNumber,
      decision: parsed.data.decision,
      actorId: session?.userId ?? guestCookie?.guestId,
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

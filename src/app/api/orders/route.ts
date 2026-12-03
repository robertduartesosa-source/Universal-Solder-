import crypto from 'crypto';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  GUEST_QUOTE_COOKIE_NAME,
  getCurrentSession,
  isAutoVerifiedAuthProvider,
  isStaffRole,
  isVerifiedMasterSession,
  readGuestQuotesCookie,
  resolveUserPhoneVerified,
  signGuestQuotesToken,
} from '@/lib/auth';
import { getRepository, type SnapFixRepository } from '@/lib/db';
import { getRequestLocale, st, type ServerLocale } from '@/lib/i18n-server';
import { sendCompanyNewOrderOrQuoteEmail } from '@/lib/maintenance-mailer';
import { syncDueRecurringMaintenanceOrders } from '@/lib/recurring-maintenance';
import { sendBackgroundPushToStaff } from '@/lib/web-push-server';
import type { OrderStage, RepairOrder } from '@/types/snapfix';

function resolveRequestBaseUrl(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const forwardedHost = request.headers.get('x-forwarded-host')?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.trim() || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return 'https://universalsolder.vercel.app';
  }
}

function scheduleNewOrderOrQuoteNotifications(params: {
  repo: SnapFixRepository;
  order: RepairOrder;
  isQuote: boolean;
  portalBaseUrl: string;
  locale: ServerLocale;
}) {
  const { repo, order, isQuote, portalBaseUrl, locale } = params;
  after(async () => {
    try {
      const [marketingConfig, workshopAddress, masterAdmins] = await Promise.all([
        repo.getMarketingEmailConfig(),
        repo.getWorkshopAddress(),
        repo.listUsersByRoles(['MASTER_ADMIN']).catch(() => []),
      ]);

      const extraCompanyEmails = masterAdmins
        .filter((u) => u.isActive !== false && u.email && u.email !== 'admin@snapfix.io')
        .map((u) => u.email);

      const deviceName = `${order.device.brand} ${order.device.model}`.trim();
      const issuePreview = order.device.issueDescription.slice(0, 110);

      await Promise.allSettled([
        sendCompanyNewOrderOrQuoteEmail({
          order,
          isQuote,
          marketingConfig,
          extraCompanyEmails,
          workshopAddress,
          portalBaseUrl,
          locale,
        }),
        sendBackgroundPushToStaff({
          title: isQuote
            ? `Nueva Cotización · ${order.orderNumber}`
            : `Nueva Orden · ${order.orderNumber}`,
          body: `${deviceName} (${order.customerName}) — ${issuePreview}`,
          url: `/admin?order=${encodeURIComponent(order.orderNumber)}`,
          tag: `universsolder-new-${order.orderNumber}`,
          orderNumber: order.orderNumber,
          kind: isQuote ? 'NEW_QUOTE' : 'NEW_ORDER',
        }),
      ]);
    } catch (err) {
      console.error('[POST /api/orders -> after notifications]', err);
    }
  });
}

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
};

function buildOrdersVersionSig(orders: RepairOrder[]): string {
  return orders
    .map(
      (o) =>
        `${o.orderNumber}:${o.updatedAt}:${o.currentStage}:${o.fulfillmentMethod}:${o.evaluationStatus ?? ''}:${o.localPickup?.status ?? ''}:${o.localPickup?.devicePickedUp ? '1' : '0'}:${o.upsDispatch?.trackingNumber ?? ''}`
    )
    .join('|');
}

function respondWithOrders(
  orders: RepairOrder[],
  summaryMode: boolean,
  sinceSig: string | null
) {
  const versionSig = buildOrdersVersionSig(orders);
  if (sinceSig !== null && sinceSig === versionSig) {
    return NextResponse.json(
      { unchanged: true, versionSig },
      { headers: NO_STORE_HEADERS }
    );
  }
  return NextResponse.json(
    {
      orders: summaryMode ? orders.map(toOrderSummary) : orders,
      versionSig,
    },
    { headers: NO_STORE_HEADERS }
  );
}

/**
 * Versión ligera de una orden para listados de tarjetas (Portal Cliente):
 * elimina imágenes base64 pesadas y conserva solo lo necesario para renderizar al instante.
 */
function toOrderSummary(order: RepairOrder): RepairOrder {
  return {
    ...order,
    device: {
      ...order.device,
      photoDataUrls: [],
    },
    repairPhotos: undefined,
    paymentReceipt: order.paymentReceipt
      ? {
          ...order.paymentReceipt,
          clientSignatureDataUrl: undefined,
        }
      : undefined,
    statusHistory:
      order.statusHistory.length > 0
        ? [order.statusHistory[order.statusHistory.length - 1]]
        : [],
  };
}

const createOrderSchema = z.object({
  customerName: z.string().min(2).optional(),
  customerEmail: z.string().trim().email().or(z.literal('')).optional(),
  customerPhone: z.string().optional(),
  fulfillmentMethod: z
    .enum(['UPS_SHIPPING', 'LOCAL_PICKUP', 'OMAHA_DROPOFF'])
    .optional(),
  pendingEvaluation: z.boolean().optional(),
  guestQuote: z.boolean().optional(),
  quoteOrigin: z.enum(['HOMEPAGE_SHORTCUT', 'PORTAL']).optional(),
  shippingAddress: z
    .object({
      streetAddress: z.string().min(3),
      city: z.string().min(2),
      state: z.string().min(2).max(20),
      zipCode: z.string().min(4).max(12),
    })
    .optional(),
  device: z.object({
    category: z.enum(['CONSOLE', 'LAPTOP', 'MOTHERBOARD', 'MONITOR', 'SMARTPHONE']),
    brand: z.string().min(1),
    model: z.string().min(1),
    serialNumber: z.string().optional(),
    issueDescription: z.string().min(5),
    photoDataUrls: z.array(z.string()).max(4).default([]),
  }),
  diagnostic: z
    .object({
      aiProvider: z.string(),
      isDemoFallback: z.boolean().default(false),
      suspectedFault: z.string(),
      severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
      confidenceScore: z.number().min(0).max(100),
      requiredParts: z.array(z.string()),
      technicalSummary: z.string(),
      repairPlan: z
        .array(
          z.object({
            title: z.string(),
            detail: z.string(),
          })
        )
        .max(12)
        .optional(),
      microsolderingLikely: z.boolean(),
      minPriceUsd: z.number().min(0),
      maxPriceUsd: z.number().min(0),
      estimatedDays: z.string(),
    })
    .optional(),
});

export async function GET(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || undefined;
    const stage = (searchParams.get('stage') as OrderStage | null) || undefined;
    const scope = searchParams.get('scope') || 'mine';
    const summaryMode = searchParams.get('view') === 'summary';
    const sinceSig = searchParams.get('sinceSig');

    const repo = await getRepository();

    // Sección exclusiva de Archivadas del Admin Máster
    if (scope === 'archived') {
      if (!session || !isVerifiedMasterSession(session)) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Solo el Admin Máster verificado puede consultar las órdenes archivadas.',
              'Only the verified Master Admin can view archived orders.'
            ),
          },
          { status: 403 }
        );
      }
      const orders = await repo.listOrders({
        stage,
        search,
        archivedMode: 'ONLY_ARCHIVED',
      });
      return respondWithOrders(orders, summaryMode, sinceSig);
    }

    if (scope === 'all') {
      if (!session || !isStaffRole(session.role)) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Acceso restringido al personal técnico de UniversSolder.',
              'Access restricted to UniversSolder workshop staff.'
            ),
          },
          { status: 403 }
        );
      }

      // Tanto el Admin Máster (o ADMIN) como los Técnicos ven TODAS las órdenes activas
      // sin finalizar del taller en el listado general (nunca las archivadas/finalizadas).
      // Cada técnico solo puede modificar las que tiene asignadas; las de otros técnicos
      // se abren en modo consulta (solo lectura + comentarios extras al historial).
      if (
        isVerifiedMasterSession(session) ||
        session.role === 'ADMIN' ||
        session.role === 'TECHNICIAN'
      ) {
        let orders = await repo.listOrders({
          stage,
          search,
          archivedMode: 'EXCLUDE_ARCHIVED',
        });
        const spawned = await syncDueRecurringMaintenanceOrders(repo, {
          preloadedOrders: orders,
        });
        if (spawned.length > 0) {
          orders = await repo.listOrders({
            stage,
            search,
            archivedMode: 'EXCLUDE_ARCHIVED',
          });
        }
        orders = orders.filter((o) => !o.deliveryConfirmation?.confirmed);
        return respondWithOrders(orders, summaryMode, sinceSig);
      }

      return NextResponse.json(
        { error: st(locale, 'Acceso restringido.', 'Access restricted.') },
        { status: 403 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { orders: [], versionSig: '' },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Los clientes SIEMPRE ven TODAS sus órdenes, incluidas las archivadas por el taller/admin
    const isStaff = isStaffRole(session.role);
    let orders = await repo.listOrders({
      userId: isStaff ? undefined : session.userId,
      customerEmail: isStaff ? undefined : session.email.trim() || undefined,
      stage,
      search,
      archivedMode: isStaff ? 'EXCLUDE_ARCHIVED' : 'INCLUDE_ALL',
    });
    if (isStaff) {
      orders = orders.filter((o) => !o.deliveryConfirmation?.confirmed);
    }
    const spawned = await syncDueRecurringMaintenanceOrders(repo, {
      userId: isStaff ? undefined : session.userId,
      preloadedOrders: orders,
    });
    if (spawned.length > 0) {
      orders = [...spawned, ...orders];
    }
    return respondWithOrders(orders, summaryMode, sinceSig);
  } catch (error) {
    console.error('[GET /api/orders]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'Error al consultar las órdenes.',
          'Failed to load orders.'
        ),
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            st(
              locale,
              'Datos incompletos para generar la orden.',
              'Incomplete order details.'
            ),
        },
        { status: 400 }
      );
    }

    const session = await getCurrentSession();
    const isPendingEval = Boolean(parsed.data.pendingEvaluation);
    const isGuestQuoteRequest = !session && isPendingEval && Boolean(parsed.data.guestQuote);

    if (!session && !isGuestQuoteRequest) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes iniciar sesión con una cuenta verificada para crear una orden.',
            'You must sign in with a verified account to create a repair order.'
          ),
        },
        { status: 401 }
      );
    }

    const repo = await getRepository();
    const storedUser = session ? await repo.findUserById(session.userId) : null;
    if (
      session &&
      (!storedUser ||
        storedUser.isActive === false ||
        (!isAutoVerifiedAuthProvider(storedUser.authProvider) &&
          storedUser.emailVerified !== true))
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu cuenta requiere verificación antes de crear órdenes en el sistema.',
            'Your account must be verified before creating orders.'
          ),
        },
        { status: 403 }
      );
    }

    if (!isPendingEval) {
      const requestedMethod = parsed.data.fulfillmentMethod ?? 'OMAHA_DROPOFF';
      const methodsConfig = await repo.getFulfillmentMethodsConfig();
      if (!methodsConfig[requestedMethod]) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Este método de entrega no está disponible por el momento. Selecciona otra opción habilitada.',
              'This delivery method is not available at the moment. Please choose another available option.'
            ),
          },
          { status: 400 }
        );
      }
    }
    const resolvedDiagnostic = parsed.data.diagnostic ?? {
      aiProvider: 'pending-technician-evaluation',
      isDemoFallback: false,
      suspectedFault: st(
        locale,
        'En evaluación técnica directa por nuestro taller',
        'Under direct workshop technical evaluation'
      ),
      severity: 'MEDIUM' as const,
      confidenceScore: 0,
      requiredParts: [],
      technicalSummary: st(
        locale,
        'Tu dispositivo está siendo evaluado por nuestros técnicos para definir los pasos exactos y el precio final del arreglo.',
        'Your device is being evaluated by our technicians to define the exact repair steps and final price.'
      ),
      repairPlan: [],
      microsolderingLikely: false,
      minPriceUsd: 0,
      maxPriceUsd: 0,
      estimatedDays: st(locale, 'Por confirmar', 'To be confirmed'),
    };

    if (isGuestQuoteRequest) {
      const existingGuest = await readGuestQuotesCookie();
      const guestId =
        existingGuest?.guestId || `guest_${crypto.randomBytes(6).toString('hex')}`;
      const order = await repo.createOrder({
        userId: guestId,
        payload: {
          customerName:
            parsed.data.customerName?.trim() ||
            st(locale, 'Cliente en Cotización', 'Quote Visitor'),
          customerEmail: parsed.data.customerEmail?.trim().toLowerCase() || '',
          customerPhone: parsed.data.customerPhone?.trim() || undefined,
          fulfillmentMethod: parsed.data.fulfillmentMethod ?? 'OMAHA_DROPOFF',
          shippingAddress: parsed.data.shippingAddress,
          device: parsed.data.device,
          diagnostic: resolvedDiagnostic,
          pendingEvaluation: true,
          quoteOrigin: parsed.data.quoteOrigin ?? 'HOMEPAGE_SHORTCUT',
        },
      });

      const portalBaseUrl = resolveRequestBaseUrl(request);
      scheduleNewOrderOrQuoteNotifications({
        repo,
        order,
        isQuote: true,
        portalBaseUrl,
        locale,
      });

      const guestToken = await signGuestQuotesToken({
        guestId,
        orderNumbers: [...(existingGuest?.orderNumbers ?? []), order.orderNumber],
      });
      const response = NextResponse.json(
        { order, isGuestQuote: true },
        { status: 201 }
      );
      response.cookies.set(GUEST_QUOTE_COOKIE_NAME, guestToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return response;
    }

    const activeUser = storedUser!;
    if (activeUser.role === 'CLIENT' && !resolveUserPhoneVerified(activeUser)) {
      return NextResponse.json(
        {
          code: 'PHONE_NOT_VERIFIED',
          error: st(
            locale,
            'Debes verificar tu número de teléfono por SMS antes de crear una orden.',
            'You must verify your phone number via SMS before creating an order.'
          ),
        },
        { status: 403 }
      );
    }
    const resolvedEmail =
      parsed.data.customerEmail?.trim().toLowerCase() ||
      activeUser.email?.trim().toLowerCase() ||
      '';
    let ownerUserId = activeUser.id;
    if (
      resolvedEmail &&
      (resolvedEmail !== (activeUser.email || '').toLowerCase() ||
        isStaffRole(activeUser.role))
    ) {
      const matchedClient = await repo.findUserByEmailAndRole(resolvedEmail, 'CLIENT');
      if (matchedClient) {
        ownerUserId = matchedClient.id;
      }
    }

    const order = await repo.createOrder({
      userId: ownerUserId,
      payload: {
        customerName: parsed.data.customerName?.trim() || activeUser.name,
        customerEmail: resolvedEmail,
        customerPhone: parsed.data.customerPhone?.trim() || activeUser.phone,
        fulfillmentMethod: parsed.data.fulfillmentMethod ?? 'OMAHA_DROPOFF',
        shippingAddress: parsed.data.shippingAddress,
        device: parsed.data.device,
        diagnostic: resolvedDiagnostic,
        pendingEvaluation: isPendingEval,
        quoteOrigin: parsed.data.quoteOrigin ?? (isPendingEval ? 'PORTAL' : undefined),
      },
    });

    const portalBaseUrl = resolveRequestBaseUrl(request);
    scheduleNewOrderOrQuoteNotifications({
      repo,
      order,
      isQuote: isPendingEval,
      portalBaseUrl,
      locale,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/orders]', error);
    return NextResponse.json(
      { error: 'No se pudo generar la orden y el código de barras.' },
      { status: 500 }
    );
  }
}

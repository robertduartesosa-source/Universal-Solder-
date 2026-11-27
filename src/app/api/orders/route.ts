import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { syncDueRecurringMaintenanceOrders } from '@/lib/recurring-maintenance';
import type { OrderStage, RepairOrder } from '@/types/snapfix';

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
  customerEmail: z.string().email().optional(),
  customerPhone: z.string().optional(),
  fulfillmentMethod: z
    .enum(['UPS_SHIPPING', 'LOCAL_PICKUP', 'OMAHA_DROPOFF'])
    .optional(),
  pendingEvaluation: z.boolean().optional(),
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

      // Admin Máster verificado (o ADMIN) ve todas las órdenes activas (nunca las archivadas).
      // Cada Técnico ve órdenes activas DISPONIBLES + ÚNICAMENTE las suyas (nunca las archivadas).
      if (isVerifiedMasterSession(session) || session.role === 'ADMIN') {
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
        return respondWithOrders(orders, summaryMode, sinceSig);
      }

      if (session.role === 'TECHNICIAN') {
        let orders = await repo.listOrders({
          visibleToTechnicianId: session.userId,
          stage,
          search,
          archivedMode: 'EXCLUDE_ARCHIVED',
        });
        const spawned = await syncDueRecurringMaintenanceOrders(repo, {
          preloadedOrders: orders,
        });
        if (spawned.length > 0) {
          orders = await repo.listOrders({
            visibleToTechnicianId: session.userId,
            stage,
            search,
            archivedMode: 'EXCLUDE_ARCHIVED',
          });
        }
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
      customerEmail: isStaff ? undefined : session.email,
      visibleToTechnicianId:
        session.role === 'TECHNICIAN' ? session.userId : undefined,
      stage,
      search,
      archivedMode: isStaff ? 'EXCLUDE_ARCHIVED' : 'INCLUDE_ALL',
    });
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
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes iniciar sesión con una cuenta verificada por correo electrónico para crear una orden.',
            'You must sign in with an email-verified account to create a repair order.'
          ),
        },
        { status: 401 }
      );
    }

    const repo = await getRepository();
    const storedUser = await repo.findUserById(session.userId);
    if (
      !storedUser ||
      storedUser.isActive === false ||
      (storedUser.authProvider !== 'google' && storedUser.emailVerified !== true)
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Tu cuenta requiere verificación de correo electrónico antes de crear órdenes en el sistema.',
            'Your account must have a verified email address before creating orders.'
          ),
        },
        { status: 403 }
      );
    }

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

    const isPendingEval = Boolean(parsed.data.pendingEvaluation);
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

    const resolvedEmail =
      parsed.data.customerEmail?.trim().toLowerCase() || storedUser.email;
    let ownerUserId = storedUser.id;
    if (resolvedEmail !== storedUser.email.toLowerCase() || isStaffRole(storedUser.role)) {
      const matchedClient = await repo.findUserByEmailAndRole(resolvedEmail, 'CLIENT');
      if (matchedClient) {
        ownerUserId = matchedClient.id;
      }
    }

    const order = await repo.createOrder({
      userId: ownerUserId,
      payload: {
        customerName: parsed.data.customerName?.trim() || storedUser.name,
        customerEmail: resolvedEmail,
        customerPhone: parsed.data.customerPhone?.trim() || storedUser.phone,
        fulfillmentMethod: parsed.data.fulfillmentMethod ?? 'OMAHA_DROPOFF',
        shippingAddress: parsed.data.shippingAddress,
        device: parsed.data.device,
        diagnostic: resolvedDiagnostic,
        pendingEvaluation: isPendingEval,
      },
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

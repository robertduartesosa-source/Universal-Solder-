import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { DEFAULT_FULFILLMENT_METHODS_CONFIG } from '@/lib/ups';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
};

const updateConfigSchema = z.object({
  UPS_SHIPPING: z.boolean(),
  LOCAL_PICKUP: z.boolean(),
  OMAHA_DROPOFF: z.boolean(),
});

/**
 * Devuelve qué métodos de entrega están habilitados actualmente para los clientes.
 */
export async function GET() {
  try {
    const repo = await getRepository();
    const config = await repo.getFulfillmentMethodsConfig();
    return NextResponse.json({ config }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error('[GET /api/fulfillment-methods]', error);
    return NextResponse.json(
      { config: DEFAULT_FULFILLMENT_METHODS_CONFIG },
      { headers: NO_STORE_HEADERS }
    );
  }
}

/**
 * Permite al Admin Máster / Admin activar o desactivar cada método de entrega.
 */
export async function PATCH(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    const isAdminAllowed = Boolean(
      session && (isVerifiedMasterSession(session) || session.role === 'ADMIN')
    );
    if (!isAdminAllowed || !session) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Administrador puede activar o desactivar métodos de entrega.',
            'Only an Administrator can enable or disable delivery methods.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = updateConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Configuración de métodos de entrega inválida.',
            'Invalid delivery methods configuration.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const saved = await repo.setFulfillmentMethodsConfig({
      UPS_SHIPPING: parsed.data.UPS_SHIPPING,
      LOCAL_PICKUP: parsed.data.LOCAL_PICKUP,
      OMAHA_DROPOFF: parsed.data.OMAHA_DROPOFF,
      updatedBy: session.name,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        config: saved,
        message: st(
          locale,
          'Disponibilidad de métodos de entrega actualizada.',
          'Delivery methods availability updated.'
        ),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('[PATCH /api/fulfillment-methods]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo guardar la disponibilidad de métodos de entrega.',
          'Could not save delivery methods availability.'
        ),
      },
      { status: 500 }
    );
  }
}

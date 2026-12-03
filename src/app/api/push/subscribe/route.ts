import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

export const dynamic = 'force-dynamic';

const subscribeSchema = z.object({
  endpoint: z.string().url().min(16).max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(6).max(256),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().min(16).max(2048),
});

export async function GET(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo personal autorizado puede consultar suscripciones push.',
            'Only authorized staff can check push subscriptions.'
          ),
        },
        { status: 403 }
      );
    }

    const repo = await getRepository();
    const list = await repo.listPushSubscriptions({ userId: session.userId });
    return NextResponse.json({
      count: list.length,
      endpoints: list.map((s) => s.endpoint),
    });
  } catch (error) {
    console.error('[GET /api/push/subscribe]', error);
    return NextResponse.json({ count: 0, endpoints: [] });
  }
}

export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo personal técnico o Admin Máster puede suscribirse a notificaciones push del taller.',
            'Only workshop technicians or Master Admin can subscribe to workshop push notifications.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Suscripción push inválida.',
            'Invalid push subscription payload.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const saved = await repo.savePushSubscription({
      userId: session.userId,
      role: session.role,
      userName: session.name,
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      userAgent: request.headers.get('user-agent') || undefined,
    });

    return NextResponse.json({
      subscribed: true,
      id: saved.id,
      message: st(
        locale,
        'Notificaciones push en segundo plano activadas en este dispositivo.',
        'Background push notifications enabled on this device.'
      ),
    });
  } catch (error) {
    console.error('[POST /api/push/subscribe]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo guardar la suscripción push.',
          'Could not save push subscription.'
        ),
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        { error: st(locale, 'No autorizado.', 'Unauthorized.') },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = unsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: st(locale, 'Endpoint inválido.', 'Invalid endpoint.') },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    await repo.deletePushSubscription(parsed.data.endpoint, session.userId);
    return NextResponse.json({ unsubscribed: true });
  } catch (error) {
    console.error('[DELETE /api/push/subscribe]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo desactivar la suscripción push.',
          'Could not disable push subscription.'
        ),
      },
      { status: 500 }
    );
  }
}

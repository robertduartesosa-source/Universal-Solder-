import { NextResponse } from 'next/server';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sendBackgroundPushToStaff } from '@/lib/web-push-server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        { error: st(locale, 'Solo personal autorizado.', 'Authorized staff only.') },
        { status: 403 }
      );
    }

    const result = await sendBackgroundPushToStaff(
      {
        title: st(
          locale,
          'UniversSolder · Push en 2do Plano Activo',
          'UniversSolder · Background Push Active'
        ),
        body: st(
          locale,
          'Recibirás alertas en tu teléfono de cada cotización u orden aunque la app y el navegador estén cerrados.',
          'You will receive phone alerts for every new quote or order even when the app and browser are closed.'
        ),
        url: session.role === 'MASTER_ADMIN' ? '/admin' : '/admin',
        tag: 'universsolder-push-test',
        kind: 'TEST',
      },
      { targetUserId: session.userId }
    );

    return NextResponse.json({
      ok: result.sent > 0,
      ...result,
    });
  } catch (error) {
    console.error('[POST /api/push/test]', error);
    return NextResponse.json(
      {
        ok: false,
        error: st(
          locale,
          'No se pudo enviar la notificación push de prueba.',
          'Could not send the test push notification.'
        ),
      },
      { status: 500 }
    );
  }
}

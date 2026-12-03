import { NextResponse } from 'next/server';
import { getPublicVapidKey } from '@/lib/web-push-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const publicKey = await getPublicVapidKey();
    return NextResponse.json(
      { publicKey },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('[GET /api/push/vapid-public-key]', error);
    return NextResponse.json(
      { error: 'No se pudo obtener la llave pública de notificaciones push.' },
      { status: 500 }
    );
  }
}

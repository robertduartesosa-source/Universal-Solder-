import { NextResponse } from 'next/server';
import { getRepository } from '@/lib/db';

/**
 * Devuelve la dirección oficial del taller configurada por el Admin Máster.
 * Se usa globalmente en entregas locales, visitas al taller, rastreo y etiquetado UPS.
 */
export async function GET() {
  try {
    const repo = await getRepository();
    const address = await repo.getWorkshopAddress();
    return NextResponse.json({ address });
  } catch (error) {
    console.error('[GET /api/workshop-address]', error);
    return NextResponse.json(
      { error: 'No se pudo obtener la dirección oficial del taller.' },
      { status: 500 }
    );
  }
}

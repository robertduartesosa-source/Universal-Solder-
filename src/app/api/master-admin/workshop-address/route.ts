import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const workshopAddressSchema = z.object({
  facilityName: z.string().trim().min(2),
  streetAddress: z.string().trim().min(4),
  city: z.string().trim().min(2),
  state: z.string().trim().min(2).max(20),
  zipCode: z.string().trim().min(4).max(12),
  phone: z.string().trim().max(30).optional(),
  hours: z.string().trim().max(100).optional(),
});

/**
 * Permite al Admin Máster verificado establecer o actualizar la dirección oficial del taller.
 * Se aplica automáticamente en todo el etiquetado UPS y opciones de entrega/retiro local.
 */
export async function PATCH(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede editar la dirección del taller.',
            'Only the verified Master Admin can edit the workshop address.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = workshopAddressSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Verifica que todos los campos obligatorios de la dirección del taller estén completos.',
            'Please make sure all required workshop address fields are filled out.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const saved = await repo.setWorkshopAddress(parsed.data);

    return NextResponse.json({
      address: saved,
      message: st(
        locale,
        'Dirección oficial del taller actualizada. Todas las entregas, recibos y etiquetas UPS usarán esta ubicación.',
        'Official workshop address updated. All drop-offs, receipts, and UPS labels will use this location.'
      ),
    });
  } catch (error) {
    console.error('[PATCH /api/master-admin/workshop-address]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo guardar la dirección del taller.',
          'Could not save workshop address.'
        ),
      },
      { status: 500 }
    );
  }
}

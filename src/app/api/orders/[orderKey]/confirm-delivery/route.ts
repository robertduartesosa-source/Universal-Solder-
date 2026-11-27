import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { SALES_TAX_RATE, formatUsd } from '@/lib/warranty';

const deliveryPaymentSchema = z.object({
  repairCostUsd: z.number().min(0).max(100000).optional(),
  travelFeeUsd: z.number().min(0).max(50000).optional(),
  taxRate: z.number().min(0).max(0.3).optional(),
  paymentMethod: z.string().trim().min(1).max(80).optional(),
  clientSignatureDataUrl: z
    .string()
    .trim()
    .max(500000)
    .refine((val) => val.startsWith('data:image/'), {
      message: 'Firma digital inválida.',
    })
    .optional(),
  clientSignedName: z.string().trim().min(1).max(120).optional(),
  warrantyDays: z.number().int().min(0).max(1095).optional(),
  deliveryNotes: z.string().trim().max(400).optional(),
});

/**
 * Completa el paso final "Entrega / Pago":
 * - Calcula costo del arreglo + costo de viaje + taxes (7%)
 * - Valida la firma digital del cliente
 * - Guarda la versión digital del recibo firmado en la base de datos (en la orden y en `digitalReceipts`)
 * - Marca la orden como pagada, entregada/finalizada y archivada
 * - Devuelve la orden actualizada lista para imprimir el recibo del cliente
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ orderKey: string }> }
) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el técnico asignado o un administrador autorizado puede completar Entrega / Pago y emitir el recibo.',
            'Only the assigned technician or an authorized administrator can complete Delivery / Payment and issue the receipt.'
          ),
        },
        { status: 403 }
      );
    }

    let rawBody: unknown = {};
    try {
      const text = await request.text();
      rawBody = text ? JSON.parse(text) : {};
    } catch {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Formato de datos inválido para Entrega / Pago.',
            'Invalid payload format for Delivery / Payment.'
          ),
        },
        { status: 400 }
      );
    }

    const parsed = deliveryPaymentSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error:
            firstIssue?.message ||
            st(
              locale,
              'Revisa los datos de pago ingresados.',
              'Please check the entered payment details.'
            ),
        },
        { status: 400 }
      );
    }

    const { orderKey } = await context.params;
    const repo = await getRepository();
    const existing = await repo.findOrderByKey(decodeURIComponent(orderKey));
    if (!existing) {
      return NextResponse.json(
        {
          error: st(
            locale,
            `Orden "${orderKey}" no encontrada.`,
            `Order "${orderKey}" not found.`
          ),
        },
        { status: 404 }
      );
    }

    if (existing.currentStage !== 'READY_OR_SHIPPED') {
      return NextResponse.json(
        {
          error: st(
            locale,
            'La orden debe estar en el último paso (Entrega / Pago) para cobrar y emitir el recibo.',
            'The order must be in the final step (Delivery / Payment) to collect payment and issue the receipt.'
          ),
        },
        { status: 400 }
      );
    }

    if (
      session.role === 'TECHNICIAN' &&
      existing.assignedTechnicianId &&
      existing.assignedTechnicianId !== session.userId
    ) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Esta orden pertenece a otro técnico.',
            'This order is assigned to another technician.'
          ),
        },
        { status: 403 }
      );
    }

    const updated = await repo.confirmOrderDelivery({
      orderKey: existing.orderNumber,
      repairCostUsd: parsed.data.repairCostUsd,
      travelFeeUsd: parsed.data.travelFeeUsd,
      taxRate: parsed.data.taxRate ?? SALES_TAX_RATE,
      paymentMethod: parsed.data.paymentMethod,
      clientSignatureDataUrl: parsed.data.clientSignatureDataUrl,
      clientSignedName: parsed.data.clientSignedName,
      warrantyDays: parsed.data.warrantyDays,
      deliveryNotes: parsed.data.deliveryNotes,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    const receipt = updated.paymentReceipt;
    return NextResponse.json({
      order: updated,
      receipt,
      message: st(
        locale,
        `¡Pago registrado ($${formatUsd(receipt?.amountUsd ?? 0)} USD) y recibo digital ${receipt?.receiptNumber ?? ''} guardado en la base de datos! Ya puedes imprimir el recibo para el cliente.`,
        `Payment recorded ($${formatUsd(receipt?.amountUsd ?? 0)} USD) and digital receipt ${receipt?.receiptNumber ?? ''} saved to database! You can now print the client receipt.`
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/confirm-delivery]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo registrar el pago y generar el recibo.',
          'Could not record payment and issue the receipt.'
        ),
      },
      { status: 500 }
    );
  }
}

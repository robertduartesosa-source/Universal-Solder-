import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { verifyMasterAdminPin } from '@/lib/master-pin';

const updateOrderSchema = z.object({
  masterPin: z.string().trim().regex(/^\d{6}$/),
  customerName: z.string().trim().min(2).max(120).optional(),
  customerEmail: z.string().trim().email().optional(),
  customerPhone: z.string().trim().max(40).optional(),
  fulfillmentMethod: z
    .enum(['UPS_SHIPPING', 'LOCAL_PICKUP', 'OMAHA_DROPOFF'])
    .optional(),
  deviceCategory: z
    .enum(['CONSOLE', 'LAPTOP', 'MOTHERBOARD', 'MONITOR', 'SMARTPHONE'])
    .optional(),
  deviceBrand: z.string().trim().min(1).max(80).optional(),
  deviceModel: z.string().trim().min(1).max(120).optional(),
  serialNumber: z.string().trim().max(80).optional(),
  issueDescription: z.string().trim().min(3).max(800).optional(),
  suspectedFault: z.string().trim().min(2).max(300).optional(),
  minPriceUsd: z.number().positive().optional(),
  maxPriceUsd: z.number().positive().optional(),
  finalPriceUsd: z.number().positive().nullable().optional(),
  estimatedDays: z.string().trim().max(80).optional(),
  technicianNotes: z.string().trim().max(800).optional(),
});

const deleteOrderSchema = z.object({
  masterPin: z.string().trim().regex(/^\d{6}$/),
});

/**
 * Modificar una orden existente.
 * Exige SIEMPRE el PIN único de 6 dígitos del Admin Máster para autorizar la operación.
 */
export async function PATCH(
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
            'Solo personal autorizado del taller puede modificar órdenes.',
            'Only authorized workshop staff can modify orders.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = updateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Verifica los datos de la orden y asegúrate de ingresar el PIN único de 6 dígitos del Admin Máster.',
            'Check order fields and make sure you entered the 6-digit Master Admin PIN.'
          ),
        },
        { status: 400 }
      );
    }

    const pinCheck = await verifyMasterAdminPin(parsed.data.masterPin);
    if (!pinCheck.valid) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'PIN único de Admin Máster incorrecto. Acción denegada.',
            'Incorrect Master Admin PIN. Action denied.'
          ),
        },
        { status: 401 }
      );
    }

    const { orderKey } = await context.params;
    const repo = await getRepository();
    const updated = await repo.updateOrderDetails({
      orderKey: decodeURIComponent(orderKey),
      customerName: parsed.data.customerName,
      customerEmail: parsed.data.customerEmail,
      customerPhone: parsed.data.customerPhone,
      fulfillmentMethod: parsed.data.fulfillmentMethod,
      deviceCategory: parsed.data.deviceCategory,
      deviceBrand: parsed.data.deviceBrand,
      deviceModel: parsed.data.deviceModel,
      serialNumber: parsed.data.serialNumber,
      issueDescription: parsed.data.issueDescription,
      suspectedFault: parsed.data.suspectedFault,
      minPriceUsd: parsed.data.minPriceUsd,
      maxPriceUsd: parsed.data.maxPriceUsd,
      finalPriceUsd: parsed.data.finalPriceUsd,
      estimatedDays: parsed.data.estimatedDays,
      technicianNotes: parsed.data.technicianNotes,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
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

    return NextResponse.json({
      order: updated,
      message: st(
        locale,
        `Orden ${updated.orderNumber} modificada correctamente con PIN de Admin Máster.`,
        `Order ${updated.orderNumber} updated successfully with Master Admin PIN.`
      ),
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[orderKey]/manage]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo modificar la orden.',
          'Could not modify order.'
        ),
      },
      { status: 500 }
    );
  }
}

/**
 * Eliminar permanentemente una orden.
 * Exige SIEMPRE el PIN único de 6 dígitos del Admin Máster para autorizar la eliminación.
 */
export async function DELETE(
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
            'Solo personal autorizado del taller puede eliminar órdenes.',
            'Only authorized workshop staff can delete orders.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = deleteOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa el PIN único de 6 dígitos del Admin Máster para eliminar esta orden.',
            'Enter the unique 6-digit Master Admin PIN to delete this order.'
          ),
        },
        { status: 400 }
      );
    }

    const pinCheck = await verifyMasterAdminPin(parsed.data.masterPin);
    if (!pinCheck.valid) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'PIN único de Admin Máster incorrecto. No se eliminó la orden.',
            'Incorrect Master Admin PIN. Order was not deleted.'
          ),
        },
        { status: 401 }
      );
    }

    const { orderKey } = await context.params;
    const decoded = decodeURIComponent(orderKey);
    const repo = await getRepository();
    const deleted = await repo.deleteOrderPermanently(decoded);
    if (!deleted) {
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

    return NextResponse.json({
      deleted: true,
      orderNumber: decoded,
      message: st(
        locale,
        `Orden ${decoded} eliminada permanentemente.`,
        `Order ${decoded} permanently deleted.`
      ),
    });
  } catch (error) {
    console.error('[DELETE /api/orders/[orderKey]/manage]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo eliminar la orden.',
          'Could not delete order.'
        ),
      },
      { status: 500 }
    );
  }
}

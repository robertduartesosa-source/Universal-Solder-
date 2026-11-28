import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { isOrderEligibleForClientMaintenance } from '@/lib/maintenance';

const createAppointmentSchema = z.object({
  orderNumber: z.string().trim().min(3),
  preferredDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferredTimeSlot: z.string().trim().min(3).max(40),
  fulfillmentMethod: z.enum(['UPS_SHIPPING', 'LOCAL_PICKUP', 'OMAHA_DROPOFF']),
  notes: z.string().trim().max(400).optional(),
  recurringEnabled: z.boolean().optional(),
});

export async function GET(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        { error: st(locale, 'Debes iniciar sesión.', 'You must sign in.') },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const scope = searchParams.get('scope') || 'mine';
    const repo = await getRepository();

    if (scope === 'all' && isStaffRole(session.role)) {
      const appointments = await repo.listMaintenanceAppointments();
      return NextResponse.json({ appointments });
    }

    const appointments = await repo.listMaintenanceAppointments({
      userId: session.userId,
    });
    return NextResponse.json({ appointments });
  } catch (error) {
    console.error('[GET /api/maintenance-appointments]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudieron cargar las citas de mantenimiento.',
          'Could not load maintenance appointments.'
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
            'Inicia sesión en tu cuenta para agendar una cita de mantenimiento.',
            'Sign in to your account to schedule a maintenance appointment.'
          ),
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = createAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Completa orden, fecha y horario válido para crear tu cita.',
            'Please provide a valid order, date, and time slot to book your appointment.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const order = await repo.findOrderByKey(parsed.data.orderNumber);
    if (!order) {
      return NextResponse.json(
        { error: st(locale, 'Orden no encontrada.', 'Order not found.') },
        { status: 404 }
      );
    }

    const sessionEmail = session.email.trim().toLowerCase();
    const isOwner =
      order.userId === session.userId ||
      (Boolean(sessionEmail) &&
        order.customerEmail.trim().toLowerCase() === sessionEmail);
    if (!isStaffRole(session.role) && !isOwner) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo puedes agendar citas de mantenimiento para tus propias órdenes.',
            'You can only schedule maintenance appointments for your own orders.'
          ),
        },
        { status: 403 }
      );
    }

    if (!isOrderEligibleForClientMaintenance(order)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo puedes agendar mantenimiento cuando la orden esté finalizada y el técnico haya estipulado que tu dispositivo lleva mantenimiento.',
            'You can only schedule maintenance once the order is finalized and your technician has specified that your device requires maintenance.'
          ),
        },
        { status: 400 }
      );
    }

    const appointment = await repo.createMaintenanceAppointment({
      orderNumber: order.orderNumber,
      userId: order.userId,
      customerName: order.customerName || session.name,
      customerEmail: order.customerEmail || session.email,
      customerPhone: order.customerPhone,
      deviceSummary: `${order.device.brand} ${order.device.model}`,
      preferredDate: parsed.data.preferredDate,
      preferredTimeSlot: parsed.data.preferredTimeSlot,
      fulfillmentMethod: parsed.data.fulfillmentMethod,
      notes: parsed.data.notes,
    });

    // Genera inmediatamente la orden recurrente de mantenimiento en la cola global del taller
    // con toda la información previa del dispositivo, disponible para que cualquier técnico la reclame,
    // y manteniendo una nueva asignación de mantenimiento para el siguiente ciclo.
    const generatedOrder = await repo.spawnRecurringMaintenanceOrder({
      sourceOrderKey: order.orderNumber,
      preferredDate: appointment.preferredDate,
      preferredTimeSlot: appointment.preferredTimeSlot,
      fulfillmentMethod: appointment.fulfillmentMethod,
      clientNotes: appointment.notes,
      appointmentId: appointment.id,
      recurringEnabled:
        parsed.data.recurringEnabled ?? Boolean(order.maintenanceAlert?.recurringEnabled),
      actorId: session.userId,
      actorName: appointment.customerName,
      actorRole: session.role,
    });

    const refreshedParentOrder = await repo.findOrderByKey(order.orderNumber);
    const enrichedAppointment = generatedOrder
      ? { ...appointment, generatedOrderNumber: generatedOrder.orderNumber }
      : appointment;

    return NextResponse.json(
      {
        appointment: enrichedAppointment,
        generatedOrder,
        parentOrder: refreshedParentOrder,
        message: generatedOrder
          ? st(
              locale,
              `¡Cita agendada para el ${appointment.preferredDate} (${appointment.preferredTimeSlot})! Se creó la orden de mantenimiento ${generatedOrder.orderNumber} en la cola global del taller.`,
              `Appointment booked for ${appointment.preferredDate} (${appointment.preferredTimeSlot})! Maintenance order ${generatedOrder.orderNumber} was added to the global workshop queue.`
            )
          : st(
              locale,
              `¡Cita de mantenimiento agendada para el ${appointment.preferredDate} (${appointment.preferredTimeSlot})!`,
              `Maintenance appointment booked for ${appointment.preferredDate} (${appointment.preferredTimeSlot})!`
            ),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/maintenance-appointments]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo agendar la cita de mantenimiento.',
          'Could not schedule maintenance appointment.'
        ),
      },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import {
  computeMaintenanceState,
  sanitizeMarketingConfigForClient,
} from '@/lib/maintenance';
import { sendMaintenanceNotificationEmail } from '@/lib/maintenance-mailer';
import { syncDueRecurringMaintenanceOrders } from '@/lib/recurring-maintenance';
import type { RepairOrder } from '@/types/snapfix';

/**
 * Bandeja de Notificaciones exclusiva del Admin Máster:
 * - Alertas de mantenimiento vencidas / que llegan hoy (requieren avisar al usuario)
 * - Alertas próximas programadas por técnicos
 * - Citas de mantenimiento creadas por los clientes desde su Portal de Usuario
 * Si `?autoSend=1` y el SMTP del Correo de Publicidad está configurado, envía automáticamente
 * los avisos vencidos pendientes de envío.
 */
export async function GET(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede abrir la bandeja de notificaciones.',
            'Only the verified Master Admin can open the notification inbox.'
          ),
        },
        { status: 403 }
      );
    }

    const { searchParams, origin } = new URL(request.url);
    const autoSend = searchParams.get('autoSend') === '1';

    const repo = await getRepository();
    const [orders, allAppointments, marketingConfig, workshopAddress] = await Promise.all([
      repo.listOrders({ archivedMode: 'EXCLUDE_ARCHIVED' }),
      repo.listMaintenanceAppointments(),
      repo.getMarketingEmailConfig(),
      repo.getWorkshopAddress(),
    ]);
    void syncDueRecurringMaintenanceOrders(repo, { preloadedOrders: orders });
    const activeOrderNumbers = new Set(orders.map((o) => o.orderNumber));
    const appointments = allAppointments.filter(
      (a) =>
        activeOrderNumbers.has(a.orderNumber) ||
        Boolean(a.generatedOrderNumber && activeOrderNumbers.has(a.generatedOrderNumber))
    );

    const updatedOrdersMap = new Map<string, RepairOrder>();
    let autoSentCount = 0;
    const configuredBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      process.env.APP_URL?.trim() ||
      origin;

    // Auto-despacho SMTP cuando llega el día de la alerta y aún no se notificó por correo
    if (autoSend && marketingConfig.marketingEmail && marketingConfig.hasSmtpPassword) {
      for (const order of orders) {
        const state = computeMaintenanceState(order);
        if (state.enabled && state.isDue && !order.maintenanceAlert?.emailSentAt) {
          const dispatch = await sendMaintenanceNotificationEmail({
            order,
            marketingConfig,
            workshopAddress,
            portalBaseUrl: configuredBaseUrl,
            locale,
          });
          if (dispatch.ok && dispatch.mode === 'SMTP') {
            const updated = await repo.recordMaintenanceEmailDispatch({
              orderKey: order.orderNumber,
              fromEmail: dispatch.fromEmail,
              mode: 'SMTP',
              actorId: session.userId,
              actorName: session.name,
              actorRole: session.role,
            });
            if (updated) {
              updatedOrdersMap.set(updated.orderNumber, updated);
              autoSentCount += 1;
            }
          }
        }
      }
    }

    const resolvedOrders = orders.map(
      (o) => updatedOrdersMap.get(o.orderNumber) ?? o
    );

    const dueAlerts: RepairOrder[] = [];
    const upcomingAlerts: RepairOrder[] = [];
    const completedAlerts: RepairOrder[] = [];

    for (const order of resolvedOrders) {
      const m = computeMaintenanceState(order);
      if (!m.enabled) continue;
      if (m.state === 'COMPLETED') {
        completedAlerts.push(order);
      } else if (m.isDue) {
        dueAlerts.push(order);
      } else {
        upcomingAlerts.push(order);
      }
    }

    dueAlerts.sort(
      (a, b) =>
        computeMaintenanceState(a).daysUntilDue -
        computeMaintenanceState(b).daysUntilDue
    );
    upcomingAlerts.sort(
      (a, b) =>
        computeMaintenanceState(a).daysUntilDue -
        computeMaintenanceState(b).daysUntilDue
    );

    const pendingAppointmentsCount = appointments.filter(
      (a) => a.status === 'PENDING'
    ).length;
    const unnotifiedDueCount = dueAlerts.filter(
      (o) => !o.maintenanceAlert?.emailSentAt && !o.maintenanceAlert?.appointmentId
    ).length;

    return NextResponse.json({
      dueAlerts,
      upcomingAlerts,
      completedAlerts,
      appointments,
      marketingConfig: sanitizeMarketingConfigForClient(marketingConfig),
      unreadCount: unnotifiedDueCount + pendingAppointmentsCount,
      dueCount: dueAlerts.length,
      pendingAppointmentsCount,
      autoSentCount,
    });
  } catch (error) {
    console.error('[GET /api/master-admin/notifications]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo cargar la bandeja de notificaciones.',
          'Could not load the notification inbox.'
        ),
      },
      { status: 500 }
    );
  }
}

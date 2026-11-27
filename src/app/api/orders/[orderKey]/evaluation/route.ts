import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isStaffRole } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';

const evaluationSchema = z.object({
  suspectedFault: z.string().trim().min(1),
  technicalSummary: z.string().trim().min(1),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  microsolderingLikely: z.boolean(),
  estimatedDays: z.string().trim().min(1),
  requiredParts: z.array(z.string()).default([]),
  repairPlan: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        detail: z.string().trim().min(1),
      })
    )
    .min(1)
    .max(12),
  finalPriceUsd: z.coerce.number().positive(),
  technicianNotes: z.string().optional(),
});

/**
 * Permite al técnico que reclamó la orden (o al Admin Máster) generar el diagnóstico
 * detallado con los pasos necesarios (4, 5 o más), piezas y precio final del arreglo,
 * aprobando la evaluación para que aparezca de inmediato en la vista del cliente.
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
            'Solo personal técnico o Admin Máster autorizado puede generar diagnósticos.',
            'Only authorized technicians or Master Admin can generate diagnostics.'
          ),
        },
        { status: 403 }
      );
    }

    if (session.emailVerified === false) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Debes verificar tu correo electrónico antes de aprobar una evaluación.',
            'You must verify your email address before approving an evaluation.'
          ),
        },
        { status: 403 }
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

    if (session.role === 'TECHNICIAN') {
      if (!existing.assignedTechnicianId) {
        return NextResponse.json(
          {
            error: st(
              locale,
              'Primero debes reclamar esta orden en la cola del taller para generar su diagnóstico.',
              'You must claim this order from the workshop queue before generating its diagnosis.'
            ),
          },
          { status: 403 }
        );
      }
      if (existing.assignedTechnicianId !== session.userId) {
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
    }

    const body = await request.json();
    const parsed = evaluationSchema.safeParse(body);
    if (!parsed.success) {
      const missingFields = new Set<string>();
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key === 'suspectedFault') {
          missingFields.add(st(locale, 'falla identificada', 'identified fault'));
        } else if (key === 'technicalSummary') {
          missingFields.add(st(locale, 'resumen técnico', 'technical summary'));
        } else if (key === 'estimatedDays') {
          missingFields.add(st(locale, 'tiempo estimado', 'estimated turnaround'));
        } else if (key === 'repairPlan') {
          missingFields.add(
            st(locale, 'al menos 1 paso del procedimiento', 'at least 1 repair step')
          );
        } else if (key === 'finalPriceUsd') {
          missingFields.add(st(locale, 'precio final válido en USD', 'valid final price in USD'));
        }
      }
      const listText = Array.from(missingFields).join(', ');
      return NextResponse.json(
        {
          error: listText
            ? st(
                locale,
                `Revisa los siguientes campos requeridos: ${listText}.`,
                `Please check the following required fields: ${listText}.`
              )
            : st(
                locale,
                'Completa la falla identificada, el resumen, al menos 1 paso del procedimiento y un precio final válido en USD.',
                'Complete the identified fault, summary, at least 1 repair step, and a valid final price in USD.'
              ),
        },
        { status: 400 }
      );
    }

    const updated = await repo.submitTechnicalEvaluation({
      orderKey: existing.orderNumber,
      suspectedFault: parsed.data.suspectedFault,
      technicalSummary: parsed.data.technicalSummary,
      severity: parsed.data.severity,
      microsolderingLikely: parsed.data.microsolderingLikely,
      estimatedDays: parsed.data.estimatedDays,
      requiredParts: parsed.data.requiredParts,
      repairPlan: parsed.data.repairPlan,
      finalPriceUsd: parsed.data.finalPriceUsd,
      technicianNotes: parsed.data.technicianNotes,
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

    return NextResponse.json({
      order: updated,
      message: st(
        locale,
        `¡Evaluación aprobada y enviada al cliente! Precio final establecido: $${updated.quote.finalPriceUsd} USD (${parsed.data.repairPlan.length} pasos).`,
        `Evaluation approved and sent to the client! Final price set: $${updated.quote.finalPriceUsd} USD (${parsed.data.repairPlan.length} steps).`
      ),
    });
  } catch (error) {
    console.error('[POST /api/orders/[orderKey]/evaluation]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo guardar y aprobar la evaluación técnica.',
          'Could not save and approve the technical evaluation.'
        ),
      },
      { status: 500 }
    );
  }
}

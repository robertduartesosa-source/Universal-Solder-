'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Hourglass,
  PackageCheck,
  ShieldCheck,
  Truck,
  ClipboardCheck,
  ScanBarcode,
  ThumbsUp,
  ThumbsDown,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  getDisplayTechnicianName,
  getStageProgress,
  getStagesForFulfillment,
  isInternalAssignmentNote,
} from '@/lib/stages';
import { localizeEstimatedDays } from '@/lib/repair-plan';
import { apiFetch } from '@/lib/api-client';
import { useLanguage } from './LanguageProvider';
import RepairBeforeAfterGallery from './RepairBeforeAfterGallery';
import type { OrderStage, RepairOrder } from '@/types/snapfix';

interface TrackingPipelineProps {
  order: RepairOrder;
  onOrderUpdated?: (updated: RepairOrder) => void;
  allowQuoteDecision?: boolean;
}

const STAGE_ICONS: Record<OrderStage, React.ComponentType<{ className?: string }>> = {
  ORDER_CREATED: ClipboardCheck,
  IN_TRANSIT_RECEIVED: Truck,
  TECHNICAL_DIAGNOSIS: Hourglass,
  AWAITING_APPROVAL: Wrench,
  REPAIR_COMPLETED_QA: ShieldCheck,
  READY_OR_SHIPPED: PackageCheck,
};

function formatTimestamp(iso: string, locale: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function TrackingPipeline({
  order,
  onOrderUpdated,
  allowQuoteDecision = true,
}: TrackingPipelineProps) {
  const { locale, t } = useLanguage();
  const stages = getStagesForFulfillment(order.fulfillmentMethod);
  const progress = getStageProgress(order.currentStage, order.fulfillmentMethod);
  const currentIndex = progress.index;
  const isDeliveredFinalized = Boolean(order.deliveryConfirmation?.confirmed);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionMessage, setDecisionMessage] = useState<string | null>(null);

  const progressPercent = isDeliveredFinalized
    ? 100
    : Math.round(((currentIndex + 1) / stages.length) * 100);
  const currentStageDef = progress.stageDef;
  const displayTechnicianName = getDisplayTechnicianName(order);

  async function handleQuoteDecision(decision: 'APPROVED' | 'REJECTED') {
    setSubmittingDecision(true);
    setDecisionMessage(null);
    try {
      const res = await apiFetch<{ order: RepairOrder }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decision }),
        }
      );
      setDecisionMessage(
        decision === 'APPROVED'
          ? t(
              '¡Cotización aprobada! El taller procederá de inmediato con la reparación.',
              'Quote approved! The workshop will begin the repair right away.'
            )
          : t(
              'Cotización rechazada. El taller preparará la devolución de tu equipo.',
              'Quote declined. The workshop will prepare your device for return.'
            )
      );
      onOrderUpdated?.(res.order);
    } catch (error) {
      setDecisionMessage(
        error instanceof Error
          ? error.message
          : t('No se pudo actualizar la cotización.', 'Could not update quote.')
      );
    } finally {
      setSubmittingDecision(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green-soft px-3 py-1 text-xs font-bold text-snap-green-dark">
              {isDeliveredFinalized ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('Entregado / Finalizado', 'Delivered / Completed')}
                </>
              ) : (
                <>
                  <ScanBarcode className="h-3.5 w-3.5" />
                  {t('Etapa', 'Stage')} {progress.stepNumber} {t('de', 'of')} {progress.total}
                </>
              )}
            </span>
            <h3 className="mt-2 text-lg font-extrabold text-slate-950 sm:text-xl">
              {isDeliveredFinalized
                ? t('Entregado / Finalizado', 'Delivered / Completed')
                : locale === 'en'
                  ? currentStageDef.labelEn
                  : currentStageDef.label}
            </h3>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black text-snap-green-dark">{progressPercent}%</p>
            <p className="text-xs font-medium text-slate-500">
              {t('Progreso total', 'Total progress')}
            </p>
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-snap-green to-snap-green-dark transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {allowQuoteDecision &&
          order.quote.status === 'AWAITING_CLIENT' &&
          order.evaluationStatus !== 'FULFILLMENT_CONFIRMED' && (
            <div className="mt-5 rounded-2xl border border-snap-green bg-snap-green-soft p-4">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-extrabold text-slate-950">
                    {t(
                      'Acción requerida: Aprueba la cotización final',
                      'Action required: Approve final quote'
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700">
                    {t('Monto confirmado:', 'Confirmed amount:')}{' '}
                    <span className="font-extrabold text-snap-green-deep">
                      ${order.quote.finalPriceUsd ?? order.quote.minPriceUsd} USD
                    </span>{' '}
                    · {t('Tiempo estimado:', 'Estimated time:')}{' '}
                    {localizeEstimatedDays(order.quote.estimatedDays, locale)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submittingDecision}
                    onClick={() => handleQuoteDecision('APPROVED')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {t('Aprobar Reparación', 'Approve Repair')}
                  </button>
                  <button
                    type="button"
                    disabled={submittingDecision}
                    onClick={() => handleQuoteDecision('REJECTED')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-red-400 hover:text-red-600 disabled:opacity-60"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    {t('Rechazar', 'Decline')}
                  </button>
                </div>
              </div>
            </div>
          )}

        {decisionMessage && (
          <div className="mt-4 rounded-xl border border-snap-green-border bg-white px-4 py-2.5 text-xs font-semibold text-snap-green-deep">
            {decisionMessage}
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-kickoff sm:p-6">
        <h4 className="mb-5 text-sm font-extrabold uppercase tracking-wider text-slate-400">
          {t('Línea de Tiempo', 'Timeline')}
        </h4>

        <ol className="relative space-y-5">
          {stages.map((stage, idx) => {
            const Icon = STAGE_ICONS[stage.key] ?? Clock;
            const isCompleted = isDeliveredFinalized || idx < currentIndex;
            const isCurrent = !isDeliveredFinalized && idx === currentIndex;
            const stageEvents = order.statusHistory.filter(
              (e) =>
                e.stage === stage.key &&
                !e.isExtraComment &&
                !isInternalAssignmentNote(e.note)
            );
            const latestEvent = stageEvents[stageEvents.length - 1];

            return (
              <li key={stage.key} className="relative flex gap-4">
                {idx < stages.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-5 top-11 h-[calc(100%-0.5rem)] w-0.5 ${
                      isCompleted ? 'bg-snap-green' : 'bg-slate-200'
                    }`}
                  />
                )}

                <div
                  className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 transition ${
                    isCompleted
                      ? 'border-snap-green bg-snap-green text-slate-950'
                      : isCurrent
                        ? 'border-snap-green bg-snap-green-soft text-snap-green-dark ring-4 ring-snap-green/20'
                        : 'border-slate-200 bg-white text-slate-400'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <Icon className="h-5 w-5" />
                  )}
                </div>

                <div
                  className={`flex-1 rounded-2xl border p-4 transition ${
                    isCurrent
                      ? 'border-snap-green bg-slate-50'
                      : isCompleted
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-100 bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-950">
                        {stage.stepNumber}. {locale === 'en' ? stage.labelEn : stage.label}
                      </p>
                      {isCurrent && stage.key === 'TECHNICAL_DIAGNOSIS' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950">
                          {t('En espera de reparación', 'Awaiting repair')}
                        </span>
                      )}
                      {isCurrent && stage.key === 'AWAITING_APPROVAL' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950">
                          {t('En reparación', 'In repair')}
                        </span>
                      )}
                    </div>
                    {(isCompleted || isCurrent) && latestEvent ? (
                      <span className="text-[11px] font-semibold text-slate-500">
                        {formatTimestamp(latestEvent.createdAt, locale)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-400">
                        {t('Pendiente', 'Pending')}
                      </span>
                    )}
                  </div>

                  {/* Sub-etapas de Recogida Local: 1) Ida a recoger · 2) De regreso al taller */}
                  {stage.key === 'IN_TRANSIT_RECEIVED' &&
                    order.fulfillmentMethod === 'LOCAL_PICKUP' &&
                    (isCurrent || isCompleted) && (() => {
                      const pickedUp = Boolean(order.localPickup?.devicePickedUp) || isCompleted;
                      const agreed =
                        order.localPickup?.status === 'MUTUALLY_ACCEPTED' || pickedUp;
                      return (
                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                          <div
                            className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                              pickedUp
                                ? 'border-snap-green bg-snap-green/15 text-snap-green-dark'
                                : agreed
                                  ? 'border-snap-green bg-slate-50 text-slate-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {pickedUp ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-snap-green" />
                              ) : (
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    agreed ? 'bg-snap-green animate-pulse' : 'bg-slate-400'
                                  }`}
                                />
                              )}
                              <span>{t('1. Ida a recoger', '1. Heading to pick up')}</span>
                            </span>
                            <span className="font-mono text-[10px] opacity-80">
                              {t('Taller → Casa', 'Lab → Home')}
                            </span>
                          </div>
                          <div
                            className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                              isCompleted
                                ? 'border-snap-green bg-snap-green/15 text-snap-green-dark'
                                : pickedUp
                                  ? 'border-snap-green bg-slate-50 text-slate-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {isCompleted ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-snap-green" />
                              ) : (
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    pickedUp ? 'bg-snap-green animate-pulse' : 'bg-slate-400'
                                  }`}
                                />
                              )}
                              <span>
                                {t('2. De regreso al taller', '2. Returning to workshop')}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] opacity-80">
                              {t('Casa → Taller', 'Home → Lab')}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                  {/* Fotos Antes y Después dentro del paso "Estamos trabajando en su dispositivo" una vez completado */}
                  {stage.key === 'AWAITING_APPROVAL' &&
                    isCompleted &&
                    (order.repairPhotos?.beforePhoto || order.repairPhotos?.afterPhoto) && (
                      <div className="mt-3 border-t border-slate-200/70 pt-3">
                        <RepairBeforeAfterGallery
                          photos={order.repairPhotos}
                          showPlaceholders={false}
                          compact
                        />
                      </div>
                    )}

                  {(isCompleted || isCurrent) && displayTechnicianName && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                        <UserCheck className="h-3 w-3 text-snap-green-dark" />
                        {t('Técnico asignado:', 'Assigned technician:')}{' '}
                        {displayTechnicianName}
                      </span>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {/* Anuncio Final: Entregado / Finalizado */}
        {isDeliveredFinalized && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-snap-green bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-snap-green text-slate-950">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-base font-black text-slate-950">
                  {t('Entregado / Finalizado', 'Delivered / Completed')}
                </p>
                {order.deliveryConfirmation?.confirmedAt && (
                  <p className="text-[11px] text-slate-500">
                    {formatTimestamp(order.deliveryConfirmation.confirmedAt, locale)}
                    {order.deliveryConfirmation.confirmedByName
                      ? ` · ${order.deliveryConfirmation.confirmedByName}`
                      : ''}
                  </p>
                )}
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-snap-green px-3.5 py-1.5 text-xs font-black uppercase tracking-wide text-slate-950">
              <PackageCheck className="h-4 w-4" />
              {t('Completado', 'Completed')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

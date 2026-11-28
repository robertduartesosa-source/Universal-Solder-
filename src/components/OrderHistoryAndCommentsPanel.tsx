'use client';

import React, { useState } from 'react';
import {
  Clock,
  History,
  MessageSquarePlus,
  Send,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { getStageDefinition, localizeStatusEventNote } from '@/lib/stages';
import { useLanguage } from './LanguageProvider';
import type { RepairOrder, UserRole } from '@/types/snapfix';

interface OrderHistoryAndCommentsPanelProps {
  order: RepairOrder;
  isConsultationOnly?: boolean;
  onOrderUpdated: (updated: RepairOrder, message?: string) => void;
}

function formatDateTime(iso: string, locale: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getRoleBadgeLabel(role: UserRole, locale: 'es' | 'en'): string {
  if (role === 'MASTER_ADMIN') return locale === 'en' ? 'Master Admin' : 'Admin Máster';
  if (role === 'ADMIN') return locale === 'en' ? 'Admin' : 'Admin';
  if (role === 'TECHNICIAN') return locale === 'en' ? 'Technician' : 'Técnico';
  return locale === 'en' ? 'Client' : 'Cliente';
}

export default function OrderHistoryAndCommentsPanel({
  order,
  isConsultationOnly = false,
  onOrderUpdated,
}: OrderHistoryAndCommentsPanelProps) {
  const { locale, t } = useLanguage();
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const history = [...(order.statusHistory || [])].reverse();

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = commentInput.trim();
    if (cleaned.length < 2 || submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ comment: cleaned }),
        }
      );
      setCommentInput('');
      setFeedback({ type: 'success', text: res.message });
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo añadir el comentario al historial.',
                'Could not add the comment to the order history.'
              ),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <History className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t('Historial de la Orden y Comentarios Extras', 'Order History & Extra Comments')}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isConsultationOnly
                ? t(
                    'Puedes dejar notas de seguimiento (ej. llamada del cliente) en el historial sin modificar la orden.',
                    'You can add follow-up notes (e.g., customer call) to the history without modifying the order.'
                  )
                : t(
                    'Registro cronológico completo de eventos y comentarios del equipo técnico.',
                    'Complete chronological log of events and workshop team comments.'
                  )}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
          {history.length} {t('registros', 'entries')}
        </span>
      </div>

      {/* Formulario siempre habilitado para añadir comentario extra al historial */}
      <form
        onSubmit={handleSubmitComment}
        className="space-y-2.5 rounded-2xl border border-snap-green-border bg-white p-3.5"
      >
        <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
          <MessageSquarePlus className="h-4 w-4 text-snap-green-dark" />
          {t('Añadir comentario extra al historial', 'Add extra comment to history')}
        </label>
        <textarea
          rows={2}
          maxLength={800}
          value={commentInput}
          onChange={(e) => setCommentInput(e.target.value)}
          placeholder={t(
            'Ej. Cliente llamó preguntando por fecha estimada; se le informó que el equipo está en reparación y pidió aviso al terminar...',
            'e.g. Client called asking for estimated completion date; informed device is under repair and requested a call when ready...'
          )}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green focus:bg-white focus:ring-2 focus:ring-snap-green/20"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            {commentInput.trim().length}/800 ·{' '}
            {t(
              'No modifica etapa, precio ni datos de la orden.',
              'Does not modify stage, price, or order details.'
            )}
          </span>
          <button
            type="submit"
            disabled={submitting || commentInput.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting
              ? t('Guardando...', 'Saving...')
              : t('Añadir al Historial', 'Add to History')}
          </button>
        </div>
        {feedback && (
          <p
            className={`rounded-xl px-3 py-2 text-xs font-bold ${
              feedback.type === 'success'
                ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </form>

      {/* Lista cronológica del historial */}
      {history.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
          {t('Aún no hay eventos registrados en esta orden.', 'No events logged for this order yet.')}
        </p>
      ) : (
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {history.map((evt) => {
            const stageDef = getStageDefinition(evt.stage, order.fulfillmentMethod);
            const displayText = evt.isExtraComment
              ? evt.note
              : localizeStatusEventNote(evt.note, evt.stage, locale, order.fulfillmentMethod);
            return (
              <div
                key={evt.id}
                className={`rounded-xl border p-3 text-xs ${
                  evt.isExtraComment
                    ? 'border-snap-green-border bg-snap-green-soft/45'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {evt.isExtraComment && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-950">
                        {t('Comentario extra', 'Extra comment')}
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {stageDef.stepNumber}.{' '}
                      {locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800">
                      <UserCheck className="h-3 w-3 text-snap-green-dark" />
                      {evt.actorName}
                      <span className="font-normal text-slate-500">
                        ({getRoleBadgeLabel(evt.actorRole, locale)})
                      </span>
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(evt.createdAt, locale)}
                  </span>
                </div>
                <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-800">
                  {displayText}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Pencil, Plus, Save, X } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { apiFetch } from '@/lib/api-client';
import type { RepairOrder } from '@/types/snapfix';

interface FinalRepairSummaryControlProps {
  order: RepairOrder;
  disabled?: boolean;
  onOrderUpdated: (updated: RepairOrder, message?: string) => void;
}

function formatSummaryDate(iso?: string, locale: 'es' | 'en' = 'es'): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function FinalRepairSummaryControl({
  order,
  disabled = false,
  onOrderUpdated,
}: FinalRepairSummaryControlProps) {
  const { locale, t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(order.finalRepairSummary || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(order.finalRepairSummary || '');
    setEditing(false);
    setErrorMsg(null);
  }, [order.orderNumber, order.finalRepairSummary]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/repair-summary`,
        {
          method: 'PATCH',
          body: JSON.stringify({ summary: draft.trim() }),
        }
      );
      setEditing(false);
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo guardar el resumen técnico.',
              'Could not save technical summary.'
            )
      );
    } finally {
      setSaving(false);
    }
  }

  const hasSummary = Boolean(order.finalRepairSummary?.trim());

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-snap-green-soft text-snap-green-dark">
            <ClipboardCheck className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t('Resumen Técnico de la Reparación', 'Technical Repair Summary')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t(
                'Detalle final opcional agregado por el técnico sobre el trabajo realizado.',
                'Optional final note added by the technician about the repair work completed.'
              )}
            </p>
          </div>
        </div>

        {!editing && !disabled && (
          <button
            type="button"
            onClick={() => {
              setDraft(order.finalRepairSummary || '');
              setEditing(true);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 transition hover:border-snap-green hover:text-snap-green-dark"
          >
            {hasSummary ? (
              <>
                <Pencil className="h-3.5 w-3.5" />
                {t('Editar resumen', 'Edit summary')}
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                {t('Añadir resumen técnico', 'Add technical summary')}
              </>
            )}
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-2.5">
          <textarea
            rows={3}
            disabled={saving}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(
              'Ej. Se reemplazó el ensamble de pantalla completo, se realizó limpieza interna, cambio de pasta térmica y pruebas completas de carga, imagen y sensores...',
              'e.g. Replaced complete display assembly, performed internal cleaning, thermal paste replacement, and full charging, display, and sensor tests...'
            )}
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 outline-none focus:border-snap-green disabled:opacity-60"
          />
          {errorMsg && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
              {errorMsg}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setDraft(order.finalRepairSummary || '');
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-900"
            >
              <X className="h-3.5 w-3.5" />
              {t('Cancelar', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving
                ? t('Guardando...', 'Saving...')
                : t('Guardar resumen', 'Save summary')}
            </button>
          </div>
        </form>
      ) : hasSummary ? (
        <div className="rounded-xl border border-snap-green-border bg-white p-3.5 text-xs">
          <p className="whitespace-pre-line leading-relaxed text-slate-800">
            {order.finalRepairSummary}
          </p>
          {(order.finalRepairSummaryUpdatedByName ||
            order.finalRepairSummaryUpdatedAt) && (
            <p className="mt-2 text-[10px] font-semibold text-slate-500">
              {order.finalRepairSummaryUpdatedByName
                ? `${t('Registrado por', 'Recorded by')} ${order.finalRepairSummaryUpdatedByName}`
                : ''}
              {order.finalRepairSummaryUpdatedAt
                ? ` · ${formatSummaryDate(order.finalRepairSummaryUpdatedAt, locale)}`
                : ''}
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-500">
          {t(
            'Sin resumen técnico registrado (opcional). El técnico puede añadirlo si lo requiere.',
            'No technical summary recorded (optional). The technician can add one if needed.'
          )}
        </p>
      )}
    </div>
  );
}

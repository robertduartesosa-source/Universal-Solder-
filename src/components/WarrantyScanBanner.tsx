'use client';

import React from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  XCircle,
  ScanBarcode,
  Receipt,
} from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { getStageProgress } from '@/lib/stages';
import {
  computeWarrantyState,
  formatUsd,
  getLocalizedWarrantyTerms,
  isOrderWarrantyAndReceiptUnlocked,
  resolveOrderReceipt,
} from '@/lib/warranty';
import type { RepairOrder } from '@/types/snapfix';

interface WarrantyScanBannerProps {
  order: RepairOrder;
  highlighted?: boolean;
}

function formatDate(iso?: string, locale: 'es' | 'en' = 'es'): string {
  if (!iso) return '—';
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

export default function WarrantyScanBanner({
  order,
  highlighted = false,
}: WarrantyScanBannerProps) {
  const { locale, t } = useLanguage();

  // No mostrar banner de garantía ni recibo mientras el equipo no haya completado reparación en taller
  if (!highlighted && !isOrderWarrantyAndReceiptUnlocked(order)) {
    return null;
  }

  const warranty = computeWarrantyState(order);
  const receipt = resolveOrderReceipt(order);
  const stageProgress = getStageProgress(order.currentStage, order.fulfillmentMethod);
  const stageDef = stageProgress.stageDef;
  const stageNum = stageProgress.stepNumber;
  const stageTotal = stageProgress.total;

  const statusMeta =
    warranty.status === 'ACTIVE'
      ? {
          title: t(
            `Garantía VIGENTE · Quedan ${warranty.daysRemaining} días`,
            `Warranty ACTIVE · ${warranty.daysRemaining} days remaining`
          ),
          badge: t('VIGENTE', 'ACTIVE'),
          container: highlighted
            ? 'border-2 border-snap-green bg-snap-green-soft'
            : 'border border-snap-green-border bg-snap-green-soft/50',
          badgeCls: 'bg-snap-green text-slate-950',
          Icon: ShieldCheck,
        }
      : warranty.status === 'PENDING_ACTIVATION'
        ? {
            title: t(
              `Garantía Asignada: ${warranty.durationDays} días (se activa al entregar)`,
              `Assigned Warranty: ${warranty.durationDays} days (activates on delivery)`
            ),
            badge: t('PENDIENTE DE ACTIVACIÓN', 'PENDING ACTIVATION'),
            container: highlighted
              ? 'border-2 border-amber-300 bg-amber-50'
              : 'border border-amber-200 bg-amber-50/70',
            badgeCls: 'bg-amber-100 text-amber-900',
            Icon: Clock,
          }
        : warranty.status === 'VOID'
          ? {
              title: t('Garantía ANULADA por administración', 'Warranty VOIDED by admin'),
              badge: t('ANULADA', 'VOID'),
              container: 'border-2 border-red-300 bg-red-50',
              badgeCls: 'bg-red-600 text-white',
              Icon: XCircle,
            }
          : {
              title: t('Garantía VENCIDA', 'Warranty EXPIRED'),
              badge: t('VENCIDA', 'EXPIRED'),
              container: 'border-2 border-red-200 bg-red-50',
              badgeCls: 'bg-red-100 text-red-800',
              Icon: ShieldAlert,
            };

  const Icon = statusMeta.Icon;

  return (
    <div className={`rounded-2xl p-4 ${statusMeta.container}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <Icon className="h-5 w-5" />
          </span>
          <div>
            {highlighted && (
              <p className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-snap-green-deep">
                <ScanBarcode className="h-3.5 w-3.5" />
                {t('Código de Garantía Escaneado', 'Warranty Barcode Scanned')}
              </p>
            )}
            <p className="text-sm font-extrabold text-slate-950">{statusMeta.title}</p>
            <p className="mt-0.5 text-xs text-slate-600">
              <span className="font-bold text-slate-800">{t('Orden:', 'Order:')}</span>{' '}
              <span className="font-mono font-bold">{order.orderNumber}</span> ·{' '}
              {order.deliveryConfirmation?.confirmed
                ? t('Entregado / Finalizado', 'Delivered / Completed')
                : `${t('Etapa', 'Stage')} ${stageNum}/${stageTotal} (${locale === 'en' ? stageDef.shortLabelEn : stageDef.shortLabel})`}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-black uppercase ${statusMeta.badgeCls}`}
        >
          {statusMeta.badge}
        </span>
      </div>

      <div className="mt-3 grid gap-2 border-t border-slate-200/70 pt-3 text-[11px] sm:grid-cols-3">
        <div>
          <p className="font-bold uppercase tracking-wider text-slate-400">
            {t('Código Garantía', 'Warranty Code')}
          </p>
          <p className="font-mono font-extrabold text-slate-950">{warranty.warrantyCode}</p>
        </div>
        <div>
          <p className="font-bold uppercase tracking-wider text-slate-400">
            {t('Vigencia Asignada', 'Assigned Term')}
          </p>
          <p className="font-bold text-slate-900">
            {warranty.durationDays} {t('días', 'days')}
            {warranty.expiresAt
              ? ` · ${t('Vence', 'Exp.')} ${formatDate(warranty.expiresAt, locale)}`
              : ''}
          </p>
        </div>
        <div>
          <p className="font-bold uppercase tracking-wider text-slate-400">
            {t('Recibo de Pago', 'Payment Receipt')}
          </p>
          <p className="inline-flex items-center gap-1 font-bold text-slate-900">
            <Receipt className="h-3.5 w-3.5 text-snap-green-dark" />
            ${formatUsd(receipt.amountUsd)} USD ·{' '}
            {receipt.status === 'PAID' ? t('Pagado', 'Paid') : t('Pendiente', 'Pending')}
          </p>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-slate-600">
        {getLocalizedWarrantyTerms(warranty.terms, locale)}
      </p>
    </div>
  );
}

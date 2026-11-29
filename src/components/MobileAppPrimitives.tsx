'use client';

import React, { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

interface MobileCollapsibleCardProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpenMobile?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

/**
 * Contenedor desplegable exclusivo para modo teléfono (< 768px).
 * En PC (>= 768px) oculta el disparador móvil y muestra siempre el contenido abierto sin cambios.
 */
export function MobileCollapsibleCard({
  title,
  subtitle,
  badge,
  icon,
  defaultOpenMobile = false,
  className = 'rounded-3xl border border-slate-200 bg-white p-4 shadow-kickoff md:p-6',
  bodyClassName = '',
  children,
}: MobileCollapsibleCardProps) {
  const [openMobile, setOpenMobile] = useState(defaultOpenMobile);

  return (
    <div className={className}>
      {/* Cabecera desplegable SOLO en teléfono (< 768px) */}
      <button
        type="button"
        onClick={() => setOpenMobile((v) => !v)}
        aria-expanded={openMobile}
        className="flex w-full items-center justify-between gap-2.5 text-left md:hidden"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-extrabold text-slate-950">{title}</span>
              {badge}
            </div>
            {subtitle && (
              <p className="truncate text-[11px] font-semibold text-slate-500">{subtitle}</p>
            )}
          </div>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition">
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${openMobile ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {/* Cuerpo: colapsable en móvil, SIEMPRE visible en escritorio (>= 768px) */}
      <div
        className={`${
          openMobile ? 'mt-4 block border-t border-slate-100 pt-4' : 'hidden'
        } md:mt-0 md:block md:border-t-0 md:pt-0 ${bodyClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

export interface MobileTabItem<T extends string> {
  key: T;
  label: string;
  count?: number;
  highlight?: boolean;
}

interface MobileSegmentedTabsProps<T extends string> {
  tabs: MobileTabItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  className?: string;
}

/**
 * Selector de pestañas estilo app nativa exclusivamente para modo teléfono (< 768px).
 */
export function MobileSegmentedTabs<T extends string>({
  tabs,
  activeKey,
  onChange,
  className = '',
}: MobileSegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={`grid gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1 md:hidden ${className}`}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const active = tab.key === activeKey;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-extrabold transition active:scale-95 ${
              active
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            <span className="truncate">{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                  active
                    ? 'bg-snap-green text-slate-950'
                    : tab.highlight
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-200 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Hoja inferior nativa (Bottom Sheet) exclusivamente para modo teléfono (< 768px).
 */
export function MobileBottomSheet({
  open,
  title,
  onClose,
  children,
}: MobileBottomSheetProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 md:hidden"
      onClick={onClose}
    >
      <div
        className="mobile-ios-sheet max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white px-5 pt-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-slate-300" />
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="truncate text-base font-black text-slate-950">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  SlidersHorizontal,
  Truck,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { DEFAULT_FULFILLMENT_METHODS_CONFIG } from '@/lib/ups';
import { useLanguage } from './LanguageProvider';
import type { FulfillmentMethod, FulfillmentMethodsConfig } from '@/types/snapfix';

interface FulfillmentMethodsAdminControlProps {
  defaultOpen?: boolean;
  compact?: boolean;
}

export default function FulfillmentMethodsAdminControl({
  defaultOpen = false,
  compact = false,
}: FulfillmentMethodsAdminControlProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(defaultOpen);
  const [config, setConfig] = useState<FulfillmentMethodsConfig>(
    DEFAULT_FULFILLMENT_METHODS_CONFIG
  );
  const [loading, setLoading] = useState(true);
  const [savingMethod, setSavingMethod] = useState<FulfillmentMethod | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ config: FulfillmentMethodsConfig }>('/api/fulfillment-methods')
      .then((res) => {
        if (active && res.config) {
          setConfig(res.config);
        }
      })
      .catch(() => {
        // Conserva valores por defecto
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleToggle(method: FulfillmentMethod) {
    if (savingMethod) return;
    const nextConfig: FulfillmentMethodsConfig = {
      ...config,
      [method]: !config[method],
    };
    setSavingMethod(method);
    setFeedback(null);
    // Actualización optimista inmediata
    setConfig(nextConfig);
    try {
      const res = await apiFetch<{
        config: FulfillmentMethodsConfig;
        message: string;
      }>('/api/fulfillment-methods', {
        method: 'PATCH',
        body: JSON.stringify({
          UPS_SHIPPING: nextConfig.UPS_SHIPPING,
          LOCAL_PICKUP: nextConfig.LOCAL_PICKUP,
          OMAHA_DROPOFF: nextConfig.OMAHA_DROPOFF,
        }),
      });
      setConfig(res.config);
      const label =
        method === 'UPS_SHIPPING'
          ? t('Etiqueta Prepagada UPS', 'Prepaid UPS Label')
          : method === 'LOCAL_PICKUP'
            ? t('Retiro y Entrega Local', 'Local Pickup & Delivery')
            : t('Visita en el Taller', 'Workshop Visit');
      setFeedback({
        type: 'success',
        text: res.config[method]
          ? t(
              `${label}: ACTIVADO para clientes.`,
              `${label}: ENABLED for clients.`
            )
          : t(
              `${label}: DESACTIVADO (al cliente le saldrá "No disponible por el momento").`,
              `${label}: DISABLED (clients will see "Not available at the moment").`
            ),
      });
    } catch (err) {
      // Revierte en caso de error
      setConfig(config);
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo actualizar el método de entrega.',
                'Could not update delivery method.'
              ),
      });
    } finally {
      setSavingMethod(null);
    }
  }

  const methods: Array<{
    key: FulfillmentMethod;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    shortTitle: string;
    description: string;
  }> = [
    {
      key: 'UPS_SHIPPING',
      icon: Truck,
      title: t('Etiqueta Prepagada UPS', 'Prepaid UPS Label'),
      shortTitle: t('UPS', 'UPS'),
      description: t(
        'Envío nacional por UPS Ground con etiqueta imprimible.',
        'Nationwide UPS Ground shipping with printable label.'
      ),
    },
    {
      key: 'LOCAL_PICKUP',
      icon: MapPin,
      title: t('Retiro y Entrega Local', 'Local Pickup & Delivery'),
      shortTitle: t('Retiro Local', 'Local Pickup'),
      description: t(
        'Recogida y entrega a domicilio con tarifa acordada.',
        'Home pickup and return delivery with agreed fee.'
      ),
    },
    {
      key: 'OMAHA_DROPOFF',
      icon: Wrench,
      title: t('Visita en el Taller', 'Workshop Visit'),
      shortTitle: t('Taller', 'Workshop'),
      description: t(
        'Entrega presencial del equipo en recepción del taller.',
        'In-person drop-off at workshop reception.'
      ),
    },
  ];

  const activeCount = methods.filter((m) => config[m.key]).length;

  return (
    <div
      className={`rounded-3xl border border-slate-200 bg-white shadow-kickoff ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 text-left transition"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-snap-green-soft text-snap-green-dark">
            <SlidersHorizontal className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-slate-950 sm:text-lg">
              {t('Métodos de Entrega Disponibles', 'Available Delivery Methods')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'Activa o desactiva cada método de entrega. Los desactivados aparecerán al cliente como "No disponible por el momento".',
                'Enable or disable each delivery method. Disabled options will appear to clients as "Not available at the moment".'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {methods.map((m) => {
              const enabled = config[m.key];
              return (
                <span
                  key={m.key}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                    enabled
                      ? 'bg-snap-green-soft text-snap-green-deep'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      enabled ? 'bg-snap-green-dark' : 'bg-red-500'
                    }`}
                  />
                  {m.shortTitle}
                </span>
              );
            })}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              {activeCount}/3
            </span>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark">
            {open ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </div>
      </button>

      {open && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <div className="grid gap-3 md:grid-cols-3">
            {methods.map((m) => {
              const Icon = m.icon;
              const enabled = config[m.key];
              const isBusy = savingMethod === m.key;
              return (
                <div
                  key={m.key}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition ${
                    enabled
                      ? 'border-snap-green-border bg-snap-green-soft/40'
                      : 'border-red-200 bg-red-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          enabled
                            ? 'bg-slate-950 text-snap-green'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-extrabold text-slate-950">
                          {m.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                          {m.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-3">
                    <span
                      className={`text-xs font-extrabold ${
                        enabled ? 'text-snap-green-deep' : 'text-red-700'
                      }`}
                    >
                      {isBusy
                        ? t('Guardando...', 'Saving...')
                        : enabled
                          ? t('Disponible', 'Available')
                          : t('No disponible por el momento', 'Not available right now')}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={m.title}
                      disabled={loading || Boolean(savingMethod)}
                      onClick={() => void handleToggle(m.key)}
                      className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full border transition focus:outline-none focus:ring-2 focus:ring-snap-green/40 disabled:opacity-60 ${
                        enabled
                          ? 'border-snap-green bg-snap-green'
                          : 'border-slate-300 bg-slate-200'
                      }`}
                      style={{ width: '3.25rem' }}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition ${
                          enabled
                            ? 'translate-x-6 bg-slate-950'
                            : 'translate-x-1 bg-slate-500'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {activeCount === 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
              {t(
                'Aviso: Los 3 métodos de entrega están desactivados. Los clientes verán "No disponible por el momento" en todas las opciones hasta que actives al menos una.',
                'Notice: All 3 delivery methods are disabled. Clients will see "Not available at the moment" for every option until at least one is enabled.'
              )}
            </p>
          )}

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                feedback.type === 'success'
                  ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

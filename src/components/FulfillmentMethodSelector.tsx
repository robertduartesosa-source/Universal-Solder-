'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  DollarSign,
  MapPin,
  Navigation,
  RefreshCw,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_FULFILLMENT_METHODS_CONFIG,
  formatWorkshopCityStateZip,
  formatWorkshopHours,
  formatWorkshopShortLocation,
} from '@/lib/ups';
import { useLanguage } from './LanguageProvider';
import FulfillmentSceneAnimation from './FulfillmentSceneAnimation';
import type {
  FulfillmentMethod,
  FulfillmentMethodsConfig,
  LocalPickupAddress,
  RepairOrder,
  WorkshopAddress,
} from '@/types/snapfix';

export interface FulfillmentFormState {
  // UPS
  streetAddress: string;
  city: string;
  stateCode: string;
  zipCode: string;
  // Local Pickup & Delivery (ambas direcciones)
  sameLocalAddress: boolean;
  pickupAddress: LocalPickupAddress;
  deliveryAddress: LocalPickupAddress;
}

interface FulfillmentMethodSelectorProps {
  method: FulfillmentMethod;
  onSelectMethod: (method: FulfillmentMethod) => void;
  enabledMethods?: FulfillmentMethodsConfig;
  workshopAddress: WorkshopAddress;
  form: FulfillmentFormState;
  onChangeForm: (patch: Partial<FulfillmentFormState>) => void;
  activeOrder: RepairOrder;
  confirmedRepairPrice: number;
  editingLocalAddresses: boolean;
  onEditLocalAddresses: (editing: boolean) => void;
  refreshingLocalPickup: boolean;
  onRefreshLocalPickup: () => void;
  respondingLocalPickup: boolean;
  onClientLocalPickupDecision: (decision: 'ACCEPT' | 'DECLINE') => void;
}

function formatLocalAddressLine(addr: LocalPickupAddress): string {
  return `${addr.streetAddress}, ${addr.city}, ${addr.state} ${addr.zipCode}`;
}

export default function FulfillmentMethodSelector({
  method,
  onSelectMethod,
  enabledMethods = DEFAULT_FULFILLMENT_METHODS_CONFIG,
  workshopAddress,
  form,
  onChangeForm,
  activeOrder,
  confirmedRepairPrice,
  editingLocalAddresses,
  onEditLocalAddresses,
  refreshingLocalPickup,
  onRefreshLocalPickup,
  respondingLocalPickup,
  onClientLocalPickupDecision,
}: FulfillmentMethodSelectorProps) {
  const { locale, t } = useLanguage();

  const localPickup =
    activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' ? activeOrder.localPickup : undefined;
  const showLocalNegotiationCard =
    method === 'LOCAL_PICKUP' &&
    Boolean(localPickup) &&
    !editingLocalAddresses &&
    (localPickup?.status === 'AWAITING_TECH_QUOTE' ||
      localPickup?.status === 'AWAITING_CLIENT_ACCEPTANCE');

  function updatePickupField(field: keyof LocalPickupAddress, value: string) {
    const nextPickup: LocalPickupAddress = {
      ...form.pickupAddress,
      [field]: value,
    };
    onChangeForm({
      pickupAddress: nextPickup,
      ...(form.sameLocalAddress ? { deliveryAddress: { ...nextPickup } } : {}),
    });
  }

  function updateDeliveryField(field: keyof LocalPickupAddress, value: string) {
    onChangeForm({
      deliveryAddress: {
        ...form.deliveryAddress,
        [field]: value,
      },
    });
  }

  function handleToggleSameAddress(checked: boolean) {
    onChangeForm({
      sameLocalAddress: checked,
      ...(checked ? { deliveryAddress: { ...form.pickupAddress } } : {}),
    });
  }

  const feeUsd = localPickup?.feeUsd ?? 0;
  const combinedTotal = Math.round((confirmedRepairPrice + feeUsd) * 100) / 100;
  const upsEnabled = enabledMethods.UPS_SHIPPING !== false;
  const localEnabled = enabledMethods.LOCAL_PICKUP !== false;
  const workshopEnabled = enabledMethods.OMAHA_DROPOFF !== false;
  const isSelectedEnabled = enabledMethods[method] !== false;
  const anyMethodEnabled = upsEnabled || localEnabled || workshopEnabled;

  return (
    <div className="space-y-4">
      {/* Selector compacto tipo App Nativa SOLO en teléfono (< 768px) */}
      <div className="space-y-2.5 md:hidden">
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1">
          {[
            {
              key: 'UPS_SHIPPING' as FulfillmentMethod,
              label: 'UPS',
              enabled: upsEnabled,
              Icon: Truck,
            },
            {
              key: 'LOCAL_PICKUP' as FulfillmentMethod,
              label: t('Local', 'Local'),
              enabled: localEnabled,
              Icon: MapPin,
            },
            {
              key: 'OMAHA_DROPOFF' as FulfillmentMethod,
              label: t('Taller', 'Lab'),
              enabled: workshopEnabled,
              Icon: Wrench,
            },
          ].map(({ key, label, enabled, Icon }) => {
            const active = enabled && method === key;
            return (
              <button
                key={key}
                type="button"
                disabled={!enabled}
                onClick={() => {
                  if (enabled) onSelectMethod(key);
                }}
                aria-pressed={active}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-extrabold transition ${
                  !enabled
                    ? 'cursor-not-allowed opacity-55 text-slate-500'
                    : active
                      ? 'bg-white text-slate-950 shadow-sm ring-1 ring-snap-green'
                      : 'text-slate-600'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    !enabled
                      ? 'text-slate-400'
                      : active
                        ? 'text-snap-green-dark'
                        : 'text-slate-500'
                  }`}
                />
                <span>{label}</span>
                {!enabled && (
                  <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[9px] font-black text-red-700">
                    {t('No disp.', 'Unavail.')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Estado rápido de métodos no disponibles o dirección del taller en móvil */}
        {(!upsEnabled || !localEnabled || !workshopEnabled) && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-bold text-red-700">
            {t('No disponible por el momento:', 'Not available right now:')}{' '}
            {[
              !upsEnabled ? t('Etiqueta Prepagada UPS', 'Prepaid UPS Label') : null,
              !localEnabled ? t('Retiro y Entrega Local', 'Local Pickup & Delivery') : null,
              !workshopEnabled ? t('Visita en el Taller', 'Workshop Visit') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {workshopEnabled && method === 'OMAHA_DROPOFF' && (
          <div className="rounded-xl border border-snap-green-border bg-snap-green-soft px-3 py-2 text-xs font-semibold text-slate-800">
            {workshopAddress.streetAddress}, {formatWorkshopCityStateZip(workshopAddress)}
            {workshopAddress.hours ? ` · ${formatWorkshopHours(workshopAddress.hours, locale)}` : ''}
          </div>
        )}
      </div>

      {/* Selector modular de escritorio (>= 768px — 100% intacto en PC) */}
      <div className="hidden gap-3 md:grid md:grid-cols-3">
        {/* Módulo 1: Envío Nacional UPS */}
        <button
          type="button"
          disabled={!upsEnabled}
          onClick={() => {
            if (upsEnabled) onSelectMethod('UPS_SHIPPING');
          }}
          aria-pressed={upsEnabled && method === 'UPS_SHIPPING'}
          className={`rounded-2xl border-2 p-4 text-left transition ${
            !upsEnabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-70'
              : method === 'UPS_SHIPPING'
                ? 'border-snap-green bg-snap-green-soft/50 ring-2 ring-snap-green/20'
                : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <Truck
              className={`h-5 w-5 ${
                upsEnabled ? 'text-snap-green-dark' : 'text-slate-400'
              }`}
            />
            {upsEnabled ? (
              <span className="rounded-full bg-slate-950 px-2.5 py-0.5 text-[10px] font-bold text-white">
                {t('ENVÍO NACIONAL USA', 'NATIONWIDE USA')}
              </span>
            ) : (
              <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[10px] font-extrabold text-red-700">
                {t('No disponible por el momento', 'Not available right now')}
              </span>
            )}
          </div>
          <p
            className={`mt-3 text-base font-extrabold ${
              upsEnabled ? 'text-slate-950' : 'text-slate-500'
            }`}
          >
            {t('Etiqueta Prepagada UPS', 'Prepaid UPS Label')}
          </p>
          {!upsEnabled && (
            <p className="mt-1 text-xs text-slate-600">
              {t('No disponible por el momento.', 'Not available at the moment.')}
            </p>
          )}
        </button>

        {/* Módulo 2: Retiro y Entrega Local (a domicilio / lugar preferido) */}
        <button
          type="button"
          disabled={!localEnabled}
          onClick={() => {
            if (localEnabled) onSelectMethod('LOCAL_PICKUP');
          }}
          aria-pressed={localEnabled && method === 'LOCAL_PICKUP'}
          className={`rounded-2xl border-2 p-4 text-left transition ${
            !localEnabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-70'
              : method === 'LOCAL_PICKUP'
                ? 'border-snap-green bg-snap-green-soft/50 ring-2 ring-snap-green/20'
                : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <MapPin
              className={`h-5 w-5 ${
                localEnabled ? 'text-snap-green-dark' : 'text-slate-400'
              }`}
            />
            {localEnabled ? (
              <span className="rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-bold text-slate-950">
                {t('RETIRO · ENTREGA LOCAL', 'LOCAL PICKUP & DELIVERY')}
              </span>
            ) : (
              <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[10px] font-extrabold text-red-700">
                {t('No disponible por el momento', 'Not available right now')}
              </span>
            )}
          </div>
          <p
            className={`mt-3 text-base font-extrabold ${
              localEnabled ? 'text-slate-950' : 'text-slate-500'
            }`}
          >
            {t('Retiro y Entrega Local', 'Local Pickup & Delivery')}
          </p>
          {!localEnabled && (
            <p className="mt-1 text-xs text-slate-600">
              {t('No disponible por el momento.', 'Not available at the moment.')}
            </p>
          )}
        </button>

        {/* Módulo 3: Visita en el Taller */}
        <button
          type="button"
          disabled={!workshopEnabled}
          onClick={() => {
            if (workshopEnabled) onSelectMethod('OMAHA_DROPOFF');
          }}
          aria-pressed={workshopEnabled && method === 'OMAHA_DROPOFF'}
          className={`rounded-2xl border-2 p-4 text-left transition ${
            !workshopEnabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-70'
              : method === 'OMAHA_DROPOFF'
                ? 'border-snap-green bg-snap-green-soft/50 ring-2 ring-snap-green/20'
                : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <Wrench
              className={`h-5 w-5 ${
                workshopEnabled ? 'text-snap-green-dark' : 'text-slate-400'
              }`}
            />
            {workshopEnabled ? (
              <span className="rounded-full bg-snap-green px-2.5 py-0.5 text-[10px] font-bold text-slate-950">
                {formatWorkshopShortLocation(workshopAddress)}
              </span>
            ) : (
              <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[10px] font-extrabold text-red-700">
                {t('No disponible por el momento', 'Not available right now')}
              </span>
            )}
          </div>
          <p
            className={`mt-3 text-base font-extrabold ${
              workshopEnabled ? 'text-slate-950' : 'text-slate-500'
            }`}
          >
            {t('Visita en el Taller', 'Workshop Visit')}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {workshopEnabled ? (
              <>
                {workshopAddress.streetAddress}, {formatWorkshopCityStateZip(workshopAddress)}.
                {workshopAddress.hours
                  ? ` ${formatWorkshopHours(workshopAddress.hours, locale)}.`
                  : ''}
              </>
            ) : (
              t(
                'Este método de entrega no está disponible por el momento.',
                'This delivery method is not available at the moment.'
              )
            )}
          </p>
        </button>
      </div>

      {!anyMethodEnabled && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center text-xs font-bold text-red-700">
          {t(
            'Ningún método de entrega está disponible por el momento. Por favor intenta más tarde o contáctanos.',
            'No delivery methods are available at the moment. Please try again later or contact us.'
          )}
        </div>
      )}

      {/* Animación del método seleccionado */}
      {isSelectedEnabled && (
        <FulfillmentSceneAnimation
          method={method}
          workshopAddress={workshopAddress}
          localPickupConfirmed={
            activeOrder.fulfillmentMethod === 'LOCAL_PICKUP' &&
            activeOrder.localPickup?.status === 'MUTUALLY_ACCEPTED'
          }
        />
      )}

      {/* ==================== DETALLE MODULAR 1: UPS ==================== */}
      {isSelectedEnabled && method === 'UPS_SHIPPING' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            {t(
              'Dirección de Origen y Retorno (Etiqueta UPS)',
              'Origin & Return Address (UPS Label)'
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Calle y número *', 'Street address *')}
              </label>
              <input
                type="text"
                required
                value={form.streetAddress}
                onChange={(e) => onChangeForm({ streetAddress: e.target.value })}
                placeholder="742 Evergreen Terrace, Apt 4B"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Ciudad *', 'City *')}
              </label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => onChangeForm({ city: e.target.value })}
                placeholder="Omaha"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Estado *', 'State *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.stateCode}
                  onChange={(e) => onChangeForm({ stateCode: e.target.value })}
                  placeholder="NE"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm uppercase outline-none focus:border-snap-green"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Código Postal (ZIP) *', 'ZIP Code *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.zipCode}
                  onChange={(e) => onChangeForm({ zipCode: e.target.value })}
                  placeholder="68102"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DETALLE MODULAR 2: RETIRO Y ENTREGA LOCAL ==================== */}
      {isSelectedEnabled && method === 'LOCAL_PICKUP' && !showLocalNegotiationCard && (
        <div className="space-y-4 rounded-2xl border border-snap-green-border bg-slate-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-snap-green-dark">
                {t(
                  'Direcciones Preferidas · Recogida y Entrega Local',
                  'Preferred Addresses · Local Pickup & Delivery'
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                {t(
                  'Nuestro técnico acudirá a recoger tu dispositivo y entregártelo reparado. Al enviar ambas direcciones, tu técnico definirá la tarifa de recogida/entrega y ambos deberán aceptarla para continuar.',
                  'Our technician will pick up your device and return it repaired. Once you submit both addresses, your technician will set the pickup/delivery fee and both of you must accept to continue.'
                )}
              </p>
            </div>
          </div>

          {localPickup?.status === 'DECLINED' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
              {t(
                'Rechazaste la tarifa local anterior. Puedes modificar tus direcciones y volver a solicitar tarifa, o cambiar a Envío UPS / Visita en el Taller.',
                'You declined the previous local fee. You can adjust your addresses and request a new fee, or switch to UPS Shipping / Workshop Visit.'
              )}
            </div>
          )}

          {/* Dirección 1: Recogida */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-snap-green-soft font-mono text-xs font-black text-snap-green-dark">
                1
              </span>
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                {t('Dirección de Recogida del Dispositivo *', 'Device Pickup Address *')}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Calle, número y apto / oficina *', 'Street, number & apt / office *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.pickupAddress.streetAddress}
                  onChange={(e) => updatePickupField('streetAddress', e.target.value)}
                  placeholder={t('Ej. 1420 Dodge St, Apto 3B', 'e.g. 1420 Dodge St, Apt 3B')}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('Ciudad *', 'City *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.pickupAddress.city}
                  onChange={(e) => updatePickupField('city', e.target.value)}
                  placeholder="Omaha"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Estado *', 'State *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.pickupAddress.state}
                    onChange={(e) => updatePickupField('state', e.target.value)}
                    placeholder="NE"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm uppercase outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Código Postal *', 'ZIP Code *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.pickupAddress.zipCode}
                    onChange={(e) => updatePickupField('zipCode', e.target.value)}
                    placeholder="68102"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t(
                    'Referencia u horario preferido para recogida (opcional)',
                    'Pickup reference or preferred time window (optional)'
                  )}
                </label>
                <input
                  type="text"
                  value={form.pickupAddress.referenceNotes || ''}
                  onChange={(e) => updatePickupField('referenceNotes', e.target.value)}
                  placeholder={t(
                    'Ej. Tocar timbre 2, disponible después de las 3:00 PM',
                    'e.g. Ring bell 2, available after 3:00 PM'
                  )}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-snap-green"
                />
              </div>
            </div>
          </div>

          {/* Toggle para usar la misma dirección en la entrega */}
          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={form.sameLocalAddress}
                onChange={(e) => handleToggleSameAddress(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              {t(
                'Usar la misma dirección para la entrega de regreso',
                'Use the same address for return delivery'
              )}
            </label>
            {form.sameLocalAddress && (
              <p className="px-1 text-[11px] font-semibold text-snap-green-dark">
                {t(
                  'Se usará tu misma dirección de recogida para entregarte el dispositivo reparado.',
                  'Your pickup address will also be used to return your repaired device.'
                )}
              </p>
            )}
          </div>

          {/* Dirección 2: Entrega de Regreso (desaparece cuando se marca "misma dirección") */}
          {!form.sameLocalAddress && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-snap-green-soft font-mono text-xs font-black text-snap-green-dark">
                  2
                </span>
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                  {t(
                    'Dirección de Entrega del Dispositivo Reparado *',
                    'Repaired Device Delivery Address *'
                  )}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Calle, número y apto / oficina *', 'Street, number & apt / office *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.deliveryAddress.streetAddress}
                    onChange={(e) => updateDeliveryField('streetAddress', e.target.value)}
                    placeholder={t('Ej. 800 Farnam St, Oficina 204', 'e.g. 800 Farnam St, Suite 204')}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('Ciudad *', 'City *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.deliveryAddress.city}
                    onChange={(e) => updateDeliveryField('city', e.target.value)}
                    placeholder="Omaha"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {t('Estado *', 'State *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.deliveryAddress.state}
                      onChange={(e) => updateDeliveryField('state', e.target.value)}
                      placeholder="NE"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm uppercase outline-none focus:border-snap-green"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {t('Código Postal *', 'ZIP Code *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.deliveryAddress.zipCode}
                      onChange={(e) => updateDeliveryField('zipCode', e.target.value)}
                      placeholder="68102"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-snap-green"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t(
                      'Referencia u horario preferido para entrega (opcional)',
                      'Delivery reference or preferred time window (optional)'
                    )}
                  </label>
                  <input
                    type="text"
                    value={form.deliveryAddress.referenceNotes || ''}
                    onChange={(e) => updateDeliveryField('referenceNotes', e.target.value)}
                    placeholder={t(
                      'Ej. Entregar en recepción del trabajo',
                      'e.g. Deliver at workplace reception'
                    )}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-snap-green"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== ACUERDO MUTUO DE TARIFA LOCAL (ESPERA / ACEPTACIÓN) ==================== */}
      {showLocalNegotiationCard && localPickup && (
        <div className="space-y-4 rounded-2xl border border-snap-green bg-slate-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950 px-3 py-1 text-[11px] font-extrabold text-snap-green">
                <Navigation className="h-3.5 w-3.5" />
                {localPickup.status === 'AWAITING_TECH_QUOTE'
                  ? t(
                      'Esperando Precio de Recogida y Entrega del Técnico',
                      'Waiting for Technician Pickup & Delivery Fee'
                    )
                  : t(
                      'Tarifa de Recogida y Entrega Lista · Requiere tu Aceptación',
                      'Pickup & Delivery Fee Ready · Your Acceptance Needed'
                    )}
              </span>
              <h3 className="mt-2.5 text-lg font-black text-slate-950">
                {localPickup.status === 'AWAITING_TECH_QUOTE'
                  ? t(
                      'Tu técnico está calculando el precio de recogida y entrega',
                      'Your technician is setting your pickup and delivery price'
                    )
                  : t(
                      'Acepta el precio de recogida y entrega para continuar',
                      'Accept the pickup and delivery price to continue'
                    )}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {localPickup.status === 'AWAITING_TECH_QUOTE'
                  ? t(
                      'Ya enviamos ambas direcciones a tu técnico. En cuanto establezca y acepte la tarifa de recogida/entrega aparecerá aquí automáticamente.',
                      'We sent both addresses to your technician. As soon as they set and accept the pickup/delivery fee, it will appear here automatically.'
                    )
                  : t(
                      'Tanto el técnico como tú deben aceptar el precio de recogida y entrega local para avanzar a la Llave Maestra.',
                      'Both the technician and you must accept the local pickup and delivery price to advance to your Master Key.'
                    )}
              </p>
            </div>
          </div>

          {/* Resumen de ambas direcciones registradas */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                {t('1. Dirección de Recogida', '1. Pickup Address')}
              </p>
              <p className="mt-1 font-bold text-slate-950">
                {formatLocalAddressLine(localPickup.pickupAddress)}
              </p>
              {localPickup.pickupAddress.referenceNotes && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {localPickup.pickupAddress.referenceNotes}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-snap-green-dark">
                {t('2. Dirección de Entrega', '2. Delivery Address')}
              </p>
              <p className="mt-1 font-bold text-slate-950">
                {formatLocalAddressLine(localPickup.deliveryAddress)}
              </p>
              {localPickup.deliveryAddress.referenceNotes && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {localPickup.deliveryAddress.referenceNotes}
                </p>
              )}
            </div>
          </div>

          {/* Indicador visual de Aceptación Mutua (2 de 2) */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                localPickup.technicianAccepted
                  ? 'border-snap-green-border bg-white text-snap-green-deep'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {localPickup.technicianAccepted ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-snap-green-dark" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" />
              )}
              <span>
                {localPickup.technicianAccepted
                  ? t(
                      `Técnico aceptó (${localPickup.technicianAcceptedByName || 'Taller'})`,
                      `Technician accepted (${localPickup.technicianAcceptedByName || 'Workshop'})`
                    )
                  : t('Técnico: definiendo tarifa...', 'Technician: setting fee...')}
              </span>
            </div>

            <div
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                localPickup.clientAccepted
                  ? 'border-snap-green-border bg-white text-snap-green-deep'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {localPickup.clientAccepted ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-snap-green-dark" />
              ) : (
                <Clock className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <span>
                {localPickup.clientAccepted
                  ? t('Cliente aceptó', 'Client accepted')
                  : t('Cliente: pendiente de aceptación', 'Client: awaiting your acceptance')}
              </span>
            </div>
          </div>

          {localPickup.status === 'AWAITING_TECH_QUOTE' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onEditLocalAddresses(true)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:border-slate-900"
              >
                {t('Editar Direcciones', 'Edit Addresses')}
              </button>
              <button
                type="button"
                disabled={refreshingLocalPickup}
                onClick={onRefreshLocalPickup}
                className="inline-flex items-center gap-1.5 rounded-xl bg-snap-green px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingLocalPickup ? 'animate-spin' : ''}`}
                />
                {refreshingLocalPickup
                  ? t('Consultando tarifa...', 'Checking fee...')
                  : t('Actualizar Estado', 'Refresh Status')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Desglose de tarifa establecida por el técnico */}
              <div className="rounded-2xl border border-snap-green-border bg-white p-4">
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t('Reparación aprobada:', 'Approved repair:')}
                    </span>
                    <span className="font-bold text-slate-900">${confirmedRepairPrice} USD</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      {t(
                        'Recogida y Entrega Local (tarifa del técnico):',
                        'Local Pickup & Delivery (technician fee):'
                      )}
                    </span>
                    <span className="font-mono text-sm font-black text-snap-green-dark">
                      {feeUsd === 0 ? t('Gratis ($0 USD)', 'Free ($0 USD)') : `$${feeUsd} USD`}
                    </span>
                  </div>
                  {localPickup.technicianNotes && (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-700">
                      <strong>{t('Nota del técnico:', 'Technician note:')}</strong>{' '}
                      {localPickup.technicianNotes}
                    </p>
                  )}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-sm font-black text-slate-950">
                    <span className="inline-flex items-center gap-1.5">
                      <DollarSign className="h-4 w-4 text-snap-green-dark" />
                      {t('Total Final (Arreglo + Recogida/Entrega):', 'Final Total (Repair + Pickup/Delivery):')}
                    </span>
                    <span>${combinedTotal} USD</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={respondingLocalPickup}
                  onClick={() => onClientLocalPickupDecision('DECLINE')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-xs font-extrabold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" />
                  {t('Rechazar Tarifa / Cambiar Método', 'Decline Fee / Change Method')}
                </button>

                <button
                  type="button"
                  disabled={respondingLocalPickup}
                  onClick={() => onClientLocalPickupDecision('ACCEPT')}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-snap-green px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {respondingLocalPickup
                    ? t('Confirmando acuerdo...', 'Confirming agreement...')
                    : t(
                        'Aceptar Precio de Recogida/Entrega y Continuar',
                        'Accept Pickup/Delivery Price & Continue'
                      )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== DETALLE MODULAR 3: VISITA EN TALLER ==================== */}
      {isSelectedEnabled && method === 'OMAHA_DROPOFF' && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <p className="font-extrabold uppercase tracking-wider text-snap-green-dark">
            {t('Dirección Oficial del Taller', 'Official Workshop Address')}
          </p>
          <p className="mt-1 text-sm font-extrabold text-slate-950">
            {workshopAddress.facilityName} · {workshopAddress.streetAddress},{' '}
            {formatWorkshopCityStateZip(workshopAddress)}
          </p>
          {workshopAddress.hours && (
            <p className="mt-0.5 text-slate-600">
              {t('Horario:', 'Hours:')} {formatWorkshopHours(workshopAddress.hours, locale)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

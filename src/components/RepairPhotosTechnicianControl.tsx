'use client';

import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useLanguage } from './LanguageProvider';
import type { RepairOrder } from '@/types/snapfix';

interface RepairPhotosTechnicianControlProps {
  order: RepairOrder;
  disabled?: boolean;
  onOrderUpdated: (updated: RepairOrder, message?: string) => void;
}

async function compressRepairPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

/**
 * Panel para que el técnico (o Admin Máster) suba la foto del ANTES y la foto del DESPUÉS
 * del dispositivo durante "Estamos trabajando en su dispositivo" (y etapas posteriores).
 */
export default function RepairPhotosTechnicianControl({
  order,
  disabled = false,
  onOrderUpdated,
}: RepairPhotosTechnicianControlProps) {
  const { t } = useLanguage();
  const beforeInputRef = useRef<HTMLInputElement | null>(null);
  const afterInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadingSlot, setUploadingSlot] = useState<'before' | 'after' | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const beforePhoto = order.repairPhotos?.beforePhoto;
  const afterPhoto = order.repairPhotos?.afterPhoto;

  async function handleFileSelect(slot: 'before' | 'after', file: File | undefined) {
    if (!file || disabled) return;
    setFeedback(null);
    setUploadingSlot(slot);
    try {
      const dataUrl = await compressRepairPhoto(file);
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/repair-photos`,
        {
          method: 'POST',
          body: JSON.stringify(
            slot === 'before' ? { beforePhoto: dataUrl } : { afterPhoto: dataUrl }
          ),
        }
      );
      setFeedback({
        type: 'success',
        text:
          slot === 'before'
            ? t(
                'Foto "Cómo se recibe" guardada y visible para el cliente.',
                '"How It Was Received" photo saved and visible to the client.'
              )
            : t(
                'Foto "Cómo se entrega" guardada y visible para el cliente.',
                '"How It Is Delivered" photo saved and visible to the client.'
              ),
      });
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo subir la fotografía. Intenta nuevamente.',
                'Could not upload photo. Please try again.'
              ),
      });
    } finally {
      setUploadingSlot(null);
      if (beforeInputRef.current) beforeInputRef.current.value = '';
      if (afterInputRef.current) afterInputRef.current.value = '';
    }
  }

  async function handleRemovePhoto(slot: 'before' | 'after') {
    if (disabled) return;
    setFeedback(null);
    setUploadingSlot(slot);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/repair-photos`,
        {
          method: 'POST',
          body: JSON.stringify(
            slot === 'before' ? { beforePhoto: null } : { afterPhoto: null }
          ),
        }
      );
      setFeedback({
        type: 'success',
        text:
          slot === 'before'
            ? t('Foto "Cómo se recibe" eliminada.', '"How It Was Received" photo removed.')
            : t('Foto "Cómo se entrega" eliminada.', '"How It Is Delivered" photo removed.'),
      });
      onOrderUpdated(res.order);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('No se pudo eliminar la fotografía.', 'Could not remove photo.'),
      });
    } finally {
      setUploadingSlot(null);
    }
  }

  const uploadedCount = (beforePhoto ? 1 : 0) + (afterPhoto ? 1 : 0);
  const bothReady = Boolean(beforePhoto && afterPhoto);

  return (
    <div
      className={`space-y-4 rounded-2xl border bg-slate-50 p-4 ${
        bothReady ? 'border-snap-green-border' : 'border-amber-300'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <Camera className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {t(
                'Evidencia Fotográfica · Cómo se recibe / Cómo se entrega',
                'Photo Evidence · How It Was Received / How It Is Delivered'
              )}
            </p>
            <p className="text-[11px] text-slate-500">
              {t(
                'Obligatorio: sube ambas fotografías para poder avanzar a la siguiente etapa (Reparación completada / Prueba de calidad).',
                'Required: upload both photos before advancing to the next stage (Repair Completed / Quality Testing).'
              )}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
            bothReady
              ? 'bg-snap-green text-slate-950'
              : 'bg-amber-100 text-amber-900'
          }`}
        >
          {bothReady
            ? t('2/2 · Listo para avanzar', '2/2 · Ready to advance')
            : `${uploadedCount}/2 · ${t('Obligatorio para avanzar', 'Required to advance')}`}
        </span>
      </div>

      {/* Inputs ocultos */}
      <input
        ref={beforeInputRef}
        type="file"
        accept="image/*"
        disabled={disabled || uploadingSlot !== null}
        onChange={(e) => void handleFileSelect('before', e.target.files?.[0])}
        className="hidden"
      />
      <input
        ref={afterInputRef}
        type="file"
        accept="image/*"
        disabled={disabled || uploadingSlot !== null}
        onChange={(e) => void handleFileSelect('after', e.target.files?.[0])}
        className="hidden"
      />

      <div className="grid gap-3.5 sm:grid-cols-2">
        {/* Tarjeta 1: CÓMO SE RECIBE */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-950 text-[10px] font-black text-white">
                1
              </span>
              <span>{t('Cómo se recibe *', 'How It Was Received *')}</span>
            </span>
            {beforePhoto && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-snap-green-dark">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t('Lista', 'Saved')}</span>
              </span>
            )}
          </div>

          {beforePhoto ? (
            <div className="space-y-2 p-3">
              <img
                src={beforePhoto}
                alt={t('Vista previa cómo se recibe', 'How it was received preview')}
                className="h-40 w-full rounded-lg object-cover"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || uploadingSlot !== null}
                  onClick={() => beforeInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:border-snap-green disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {uploadingSlot === 'before'
                      ? t('Subiendo...', 'Uploading...')
                      : t('Cambiar Foto', 'Replace Photo')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={disabled || uploadingSlot !== null}
                  onClick={() => void handleRemovePhoto('before')}
                  className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                  title={t('Eliminar foto cómo se recibe', 'Remove received photo')}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3">
              <button
                type="button"
                disabled={disabled || uploadingSlot !== null}
                onClick={() => beforeInputRef.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 text-center transition hover:border-snap-green disabled:opacity-50"
              >
                {uploadingSlot === 'before' ? (
                  <RefreshCw className="h-6 w-6 animate-spin text-snap-green-dark" />
                ) : (
                  <Camera className="h-6 w-6 text-snap-green-dark" />
                )}
                <span className="text-xs font-extrabold text-slate-900">
                  {uploadingSlot === 'before'
                    ? t('Subiendo foto...', 'Uploading photo...')
                    : t('Subir "Cómo se recibe"', 'Upload "How It Was Received"')}
                </span>
                <span className="text-[10px] text-slate-500">
                  {t('Estado en que ingresó el dispositivo', 'Condition when device arrived')}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Tarjeta 2: CÓMO SE ENTREGA */}
        <div className="overflow-hidden rounded-xl border border-snap-green-border bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-snap-green text-[10px] font-black text-slate-950">
                2
              </span>
              <span>{t('Cómo se entrega *', 'How It Is Delivered *')}</span>
            </span>
            {afterPhoto && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-snap-green-dark">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t('Lista', 'Saved')}</span>
              </span>
            )}
          </div>

          {afterPhoto ? (
            <div className="space-y-2 p-3">
              <img
                src={afterPhoto}
                alt={t('Vista previa cómo se entrega', 'How it is delivered preview')}
                className="h-40 w-full rounded-lg object-cover"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || uploadingSlot !== null}
                  onClick={() => afterInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:border-snap-green disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {uploadingSlot === 'after'
                      ? t('Subiendo...', 'Uploading...')
                      : t('Cambiar Foto', 'Replace Photo')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={disabled || uploadingSlot !== null}
                  onClick={() => void handleRemovePhoto('after')}
                  className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                  title={t('Eliminar foto cómo se entrega', 'Remove delivered photo')}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3">
              <button
                type="button"
                disabled={disabled || uploadingSlot !== null}
                onClick={() => afterInputRef.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-snap-green-border bg-slate-50 px-4 text-center transition hover:border-snap-green disabled:opacity-50"
              >
                {uploadingSlot === 'after' ? (
                  <RefreshCw className="h-6 w-6 animate-spin text-snap-green-dark" />
                ) : (
                  <Camera className="h-6 w-6 text-snap-green-dark" />
                )}
                <span className="text-xs font-extrabold text-slate-900">
                  {uploadingSlot === 'after'
                    ? t('Subiendo foto...', 'Uploading photo...')
                    : t('Subir "Cómo se entrega"', 'Upload "How It Is Delivered"')}
                </span>
                <span className="text-[10px] text-slate-500">
                  {t('Estado final reparado para entrega', 'Final repaired condition for delivery')}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-bold ${
            feedback.type === 'success'
              ? 'border border-snap-green-border bg-snap-green-soft text-snap-green-deep'
              : 'border border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}

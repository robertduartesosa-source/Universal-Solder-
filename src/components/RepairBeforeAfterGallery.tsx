'use client';

import React, { useState } from 'react';
import { Camera, CheckCircle2, Clock, X, ZoomIn } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import type { RepairEvidencePhotos } from '@/types/snapfix';

interface RepairBeforeAfterGalleryProps {
  photos?: RepairEvidencePhotos;
  /** Cuando es true muestra ambos espacios incluso si el técnico aún no ha subido alguna foto */
  showPlaceholders?: boolean;
  compact?: boolean;
}

function formatPhotoTime(iso?: string, locale: 'es' | 'en' = 'es'): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

/**
 * Galería cliente de evidencia fotográfica "Antes y Después" de la reparación,
 * con vista ampliada (lightbox) y soporte completo ES / EN.
 */
export default function RepairBeforeAfterGallery({
  photos,
  showPlaceholders = true,
  compact = false,
}: RepairBeforeAfterGalleryProps) {
  const { locale, t } = useLanguage();
  const [zoomed, setZoomed] = useState<{ src: string; label: string } | null>(null);

  const beforeSrc = photos?.beforePhoto;
  const afterSrc = photos?.afterPhoto;

  if (!showPlaceholders && !beforeSrc && !afterSrc) {
    return null;
  }

  const beforeTime = formatPhotoTime(photos?.beforeUploadedAt, locale);
  const afterTime = formatPhotoTime(photos?.afterUploadedAt, locale);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600">
          <Camera className="h-3.5 w-3.5 text-snap-green-dark" />
          <span>
            {t(
              'Evidencia Fotográfica · Cómo se recibe / Cómo se entrega',
              'Photo Evidence · How It Was Received / How It Is Delivered'
            )}
          </span>
        </p>
        {(beforeSrc || afterSrc) && (
          <span className="text-[11px] font-semibold text-slate-500">
            {t('Toca una foto para ampliar', 'Tap a photo to zoom')}
          </span>
        )}
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        {/* Foto 1: CÓMO SE RECIBE */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-950 text-[10px] font-black text-white">
                1
              </span>
              <span>{t('Cómo se recibe', 'How It Was Received')}</span>
            </span>
            {beforeSrc ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green-soft px-2 py-0.5 text-[10px] font-extrabold text-snap-green-dark">
                <CheckCircle2 className="h-3 w-3" />
                <span>{t('Subida', 'Uploaded')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                <Clock className="h-3 w-3" />
                <span>{t('Pendiente', 'Pending')}</span>
              </span>
            )}
          </div>

          {beforeSrc ? (
            <button
              type="button"
              onClick={() =>
                setZoomed({
                  src: beforeSrc,
                  label: t('Cómo se recibe', 'How It Was Received'),
                })
              }
              className="group relative block w-full overflow-hidden bg-slate-950 text-left"
            >
              <img
                src={beforeSrc}
                alt={t('Foto de cómo se recibe el dispositivo', 'Photo of how the device was received')}
                className={`w-full object-cover transition duration-300 group-hover:scale-[1.02] ${
                  compact ? 'h-36 sm:h-40' : 'h-48 sm:h-52'
                }`}
              />
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                <ZoomIn className="h-3 w-3 text-snap-green" />
                <span>{t('Ampliar', 'Zoom')}</span>
              </span>
            </button>
          ) : (
            <div
              className={`flex flex-col items-center justify-center gap-1.5 px-4 text-center ${
                compact ? 'h-32' : 'h-44'
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Camera className="h-5 w-5" />
              </span>
              <p className="text-xs font-bold text-slate-600">
                {t('Cómo se recibe', 'How It Was Received')}
              </p>
              <p className="max-w-[210px] text-[11px] text-slate-500">
                {t(
                  'Tu técnico subirá aquí la fotografía del estado en que se recibió tu dispositivo.',
                  'Your technician will upload the photo showing how your device was received.'
                )}
              </p>
            </div>
          )}

          {beforeTime && (
            <p className="border-t border-slate-200 px-3.5 py-1.5 text-[10px] font-semibold text-slate-500">
              {beforeTime}
            </p>
          )}
        </div>

        {/* Foto 2: CÓMO SE ENTREGA */}
        <div className="overflow-hidden rounded-2xl border border-snap-green-border bg-slate-50">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-snap-green text-[10px] font-black text-slate-950">
                2
              </span>
              <span>{t('Cómo se entrega', 'How It Is Delivered')}</span>
            </span>
            {afterSrc ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-snap-green px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                <CheckCircle2 className="h-3 w-3" />
                <span>{t('Lista', 'Ready')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                <Clock className="h-3 w-3" />
                <span>{t('En proceso', 'In progress')}</span>
              </span>
            )}
          </div>

          {afterSrc ? (
            <button
              type="button"
              onClick={() =>
                setZoomed({
                  src: afterSrc,
                  label: t('Cómo se entrega', 'How It Is Delivered'),
                })
              }
              className="group relative block w-full overflow-hidden bg-slate-950 text-left"
            >
              <img
                src={afterSrc}
                alt={t('Foto de cómo se entrega el dispositivo', 'Photo of how the device is delivered')}
                className={`w-full object-cover transition duration-300 group-hover:scale-[1.02] ${
                  compact ? 'h-36 sm:h-40' : 'h-48 sm:h-52'
                }`}
              />
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                <ZoomIn className="h-3 w-3 text-snap-green" />
                <span>{t('Ampliar', 'Zoom')}</span>
              </span>
            </button>
          ) : (
            <div
              className={`flex flex-col items-center justify-center gap-1.5 px-4 text-center ${
                compact ? 'h-32' : 'h-44'
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Camera className="h-5 w-5" />
              </span>
              <p className="text-xs font-bold text-slate-600">
                {t('Cómo se entrega', 'How It Is Delivered')}
              </p>
              <p className="max-w-[210px] text-[11px] text-slate-500">
                {t(
                  'Tu técnico subirá aquí la fotografía del estado final en que se entrega tu dispositivo.',
                  'Your technician will upload the photo showing how your device will be delivered.'
                )}
              </p>
            </div>
          )}

          {afterTime && (
            <p className="border-t border-slate-200 px-3.5 py-1.5 text-[10px] font-semibold text-slate-500">
              {afterTime}
            </p>
          )}
        </div>
      </div>

      {/* Modal lightbox para ver la foto a tamaño completo */}
      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomed(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-700 bg-slate-950 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <p className="text-sm font-extrabold text-white">{zoomed.label}</p>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-slate-800 text-slate-200 transition hover:bg-snap-green hover:text-slate-950"
                aria-label={t('Cerrar', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[80vh] items-center justify-center bg-black p-2">
              <img
                src={zoomed.src}
                alt={zoomed.label}
                className="max-h-[76vh] w-auto max-w-full rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Cpu,
  DollarSign,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useLanguage } from './LanguageProvider';
import type { RepairOrder, RepairProcedureStep } from '@/types/snapfix';

interface TechnicianDiagnosticBuilderProps {
  order: RepairOrder;
  disabled?: boolean;
  onOrderUpdated: (updated: RepairOrder, message?: string) => void;
}

interface QuickTemplate {
  id: string;
  labelEs: string;
  labelEn: string;
  faultEs: string;
  faultEn: string;
  summaryEs: string;
  summaryEn: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  microsolderingLikely: boolean;
  daysEs: string;
  daysEn: string;
  partsEs: string[];
  partsEn: string[];
  stepsEs: RepairProcedureStep[];
  stepsEn: RepairProcedureStep[];
}

const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: 'screen',
    labelEs: 'Pantalla / Display',
    labelEn: 'Screen / Display',
    faultEs: 'Ensamble de pantalla OLED/LCD dañado con posible afectación al táctil',
    faultEn: 'Damaged OLED/LCD display assembly with possible touch digitizer impact',
    summaryEs:
      'Daño visual en el panel principal. Incluye reemplazo completo del módulo de visualización, transferencia de sensores originales y calibración final.',
    summaryEn:
      'Visible damage on the main display panel. Includes complete display module replacement, transfer of original sensors, and final calibration.',
    severity: 'MEDIUM',
    microsolderingLikely: false,
    daysEs: '1 - 2 días hábiles',
    daysEn: '1 - 2 business days',
    partsEs: [
      'Módulo Pantalla OLED/LCD OEM + Sello protector',
      'Adhesivo estructural y calibración de color',
    ],
    partsEn: [
      'OEM OLED/LCD Display Module + Protective Seal',
      'Structural Adhesive & Color Calibration',
    ],
    stepsEs: [
      {
        title: 'Desmontaje seguro e inspección de chasis',
        detail: 'Retiro controlado de la pantalla dañada y revisión del marco y flexores internos.',
      },
      {
        title: 'Reemplazo completo del módulo de pantalla',
        detail: 'Instalación del nuevo panel OEM y transferencia de precisión de sensores originales.',
      },
      {
        title: 'Sellado estructural y calibración de color',
        detail: 'Aplicación de adhesivo estructural, sello protector y calibración de brillo y táctil.',
      },
      {
        title: 'Pruebas de brillo, táctil y control de calidad (QA)',
        detail: 'Verificación multipunto del táctil, uniformidad de imagen y validación final.',
      },
    ],
    stepsEn: [
      {
        title: 'Safe Disassembly & Frame Inspection',
        detail: 'Careful removal of the damaged screen and inspection of frame and flex connectors.',
      },
      {
        title: 'Complete Display Module Replacement',
        detail: 'Installation of the new OEM panel and precision transfer of original sensors.',
      },
      {
        title: 'Structural Sealing & Color Calibration',
        detail: 'Application of structural adhesive, protective seal, and touch/color calibration.',
      },
      {
        title: 'Brightness, Touch & QA Testing',
        detail: 'Multi-point touch check, display uniformity test, and final quality sign-off.',
      },
    ],
  },
  {
    id: 'hdmi',
    labelEs: 'Puerto HDMI / USB-C',
    labelEn: 'HDMI / USB-C Port',
    faultEs: 'Daño físico en puerto HDMI / USB-C con revisión de filtros EMI y línea de video',
    faultEn: 'Physical damage on HDMI / USB-C port with EMI filter and video line check',
    summaryEs:
      'Pines fracturados o soldadura desprendida en el conector principal. Reemplazo bajo microscopio, medición en modo diodo y prueba prolongada de salida.',
    summaryEn:
      'Fractured pins or lifted solder joints on the main port. Microscope replacement, diode-mode testing, and extended output validation.',
    severity: 'HIGH',
    microsolderingLikely: true,
    daysEs: '2 - 3 días hábiles',
    daysEn: '2 - 3 business days',
    partsEs: [
      'Puerto HDMI 2.1 / USB-C OEM reforzado',
      'Filtros EMI de línea de datos',
      'Pasta térmica y limpieza técnica',
    ],
    partsEn: [
      'Reinforced OEM HDMI 2.1 / USB-C Port',
      'Data Line EMI Filters',
      'Thermal Compound & Board Cleaning',
    ],
    stepsEs: [
      {
        title: 'Desensamble y revisión bajo microscopio',
        detail: 'Acceso a placa principal para verificar pistas, pines y filtros EMI cercanos.',
      },
      {
        title: 'Microsoldadura de conector nuevo OEM',
        detail: 'Retiro del puerto dañado e instalación reforzada del nuevo conector bajo microscopio.',
      },
      {
        title: 'Medición en modo diodo y limpieza de placa',
        detail: 'Comprobación eléctrica de líneas de video, chip retimer y limpieza de flux.',
      },
      {
        title: 'Renovación térmica y reensamble certificado',
        detail: 'Aplicación de pasta térmica nueva y verificación de sistema de enfriamiento.',
      },
      {
        title: 'Prueba de video en alta resolución y QA',
        detail: 'Validación continua de imagen, audio y temperatura antes de la entrega.',
      },
    ],
    stepsEn: [
      {
        title: 'Board Disassembly & Microscope Inspection',
        detail: 'Mainboard access to inspect pads, traces, and nearby EMI filters.',
      },
      {
        title: 'Precision OEM Port Microsoldering',
        detail: 'Desoldering of damaged connector and reinforced installation under microscope.',
      },
      {
        title: 'Diode-Mode Signal Check & Cleaning',
        detail: 'Electrical check of video lines, retimer IC health, and flux cleaning.',
      },
      {
        title: 'Thermal Refresh & Certified Reassembly',
        detail: 'Application of fresh thermal compound and cooling system check.',
      },
      {
        title: 'High-Res Video Output & QA Testing',
        detail: 'Continuous display, audio, and thermal stability test before delivery.',
      },
    ],
  },
  {
    id: 'power',
    labelEs: 'Energía / Carga / Placa',
    labelEn: 'Power / Charging / Board',
    faultEs: 'Fallo en etapa de carga / alimentación (PMIC / cortocircuito en línea principal)',
    faultEn: 'Charging / power delivery failure (PMIC / main rail short circuit)',
    summaryEs:
      'Diagnóstico térmico en banco, ubicación de componentes en corto y reparación a nivel componente con pruebas completas de carga y encendido.',
    summaryEn:
      'Bench thermal diagnostics, short-circuit isolation, and component-level repair with complete charging and boot tests.',
    severity: 'HIGH',
    microsolderingLikely: true,
    daysEs: '2 - 4 días hábiles',
    daysEn: '2 - 4 business days',
    partsEs: [
      'IC controlador de carga / energía (PMIC)',
      'Capacitores / fusible térmico SMD',
      'Mantenimiento preventivo térmico',
    ],
    partsEn: [
      'Power / Charging Controller IC (PMIC)',
      'SMD Capacitors / Thermal Fuse',
      'Preventive Thermal Maintenance',
    ],
    stepsEs: [
      {
        title: 'Diagnóstico eléctrico y cámara térmica en banco',
        detail: 'Medición de líneas de voltaje para identificar cortocircuitos o bloqueos de protección.',
      },
      {
        title: 'Microsoldadura y reemplazo de componentes dañados',
        detail: 'Sustitución del controlador de carga/energía y componentes SMD afectados.',
      },
      {
        title: 'Verificación de carga y consumo estable',
        detail: 'Prueba de corriente de entrada, negociación de carga y control térmico.',
      },
      {
        title: 'Ciclos de encendido y control de calidad (QA)',
        detail: 'Validación completa de funcionamiento y estabilidad antes de entrega.',
      },
    ],
    stepsEn: [
      {
        title: 'Bench Electrical & Thermal Diagnostics',
        detail: 'Voltage rail testing to isolate short circuits or power protection locks.',
      },
      {
        title: 'Microsoldering & Component Replacement',
        detail: 'Replacement of faulty power/charging controller IC and affected SMD parts.',
      },
      {
        title: 'Charging & Current Stability Check',
        detail: 'Validation of safe charging current, USB-PD negotiation, and temperatures.',
      },
      {
        title: 'Boot Cycles & QA Certification',
        detail: 'Full power-cycle and reliability testing before delivery.',
      },
    ],
  },
  {
    id: 'liquid',
    labelEs: 'Daño por Líquido',
    labelEn: 'Liquid Damage',
    faultEs: 'Corrosión por exposición a líquido y restauración de placa principal',
    faultEn: 'Liquid exposure corrosion and mainboard restoration',
    summaryEs:
      'Descontaminación en tina ultrasónica, reconstrucción de pistas sulfatadas, reemplazo de componentes SMD y pruebas térmicas prolongadas.',
    summaryEn:
      'Ultrasonic decontamination bath, corroded trace restoration, SMD replacement, and extended thermal verification.',
    severity: 'CRITICAL',
    microsolderingLikely: true,
    daysEs: '3 - 5 días hábiles',
    daysEn: '3 - 5 business days',
    partsEs: [
      'Tratamiento en tina ultrasónica y reconstrucción de pads',
      'Componentes SMD / capacitores de potencia',
      'Limpieza y sellado interno',
    ],
    partsEn: [
      'Ultrasonic Bath & Solder Pad Reconstruction',
      'SMD Components / Power Capacitors',
      'Internal Cleaning & Protective Sealing',
    ],
    stepsEs: [
      {
        title: 'Aislamiento de energía y mapeo microscópico',
        detail: 'Desconexión segura de batería e inspección detallada de todas las áreas afectadas.',
      },
      {
        title: 'Descontaminación en tina ultrasónica',
        detail: 'Eliminación profunda de sulfatación y residuos debajo de circuitos integrados.',
      },
      {
        title: 'Reconstrucción de pistas y reemplazo SMD',
        detail: 'Restauración de pads dañados y sustitución de capacitores o integrados afectados.',
      },
      {
        title: 'Encendido controlado con inspección térmica',
        detail: 'Pruebas de consumo en fuente de laboratorio y verificación de temperatura.',
      },
      {
        title: 'Pruebas integrales de funciones y QA',
        detail: 'Validación de pantalla, carga, audio, conectividad y estabilidad general.',
      },
    ],
    stepsEn: [
      {
        title: 'Power Isolation & Microscopic Corrosion Audit',
        detail: 'Safe battery disconnection and detailed mapping of all liquid-exposed zones.',
      },
      {
        title: 'Ultrasonic Decontamination Bath',
        detail: 'Deep cleaning to neutralize oxidation and mineral residue under ICs.',
      },
      {
        title: 'Trace Restoration & SMD Replacement',
        detail: 'Reconstruction of damaged pads and replacement of corroded SMD components.',
      },
      {
        title: 'Controlled Power-Up & Thermal Check',
        detail: 'Bench power supply current monitoring and thermal camera verification.',
      },
      {
        title: 'Full Functional Testing & QA',
        detail: 'Verification of display, charging, audio, connectivity, and stability.',
      },
    ],
  },
];

function createDefaultSteps(locale: 'es' | 'en'): RepairProcedureStep[] {
  return locale === 'en'
    ? [
        {
          title: 'Physical & Electrical Bench Inspection',
          detail: 'Detailed verification of affected modules, connectors, and board lines.',
        },
        {
          title: 'Specialized Repair / Component Replacement',
          detail: 'Installation of replacement parts and technical repair following workshop standards.',
        },
        {
          title: 'Calibration, Sealing & Preventive Cleaning',
          detail: 'Internal cleaning, thermal conditioning, and precision reassembly.',
        },
        {
          title: 'Final Quality Assurance (QA)',
          detail: 'Complete functional verification before returning your device with warranty.',
        },
      ]
    : [
        {
          title: 'Inspección física y eléctrica en banco',
          detail: 'Verificación detallada de módulos, conectores y líneas afectadas del equipo.',
        },
        {
          title: 'Reparación especializada / reemplazo de pieza',
          detail: 'Intervención técnica e instalación de repuestos siguiendo estándares de taller.',
        },
        {
          title: 'Calibración, sellado y limpieza preventiva',
          detail: 'Acondicionamiento interno, cuidado térmico y reensamble de precisión.',
        },
        {
          title: 'Control de calidad final (QA)',
          detail: 'Pruebas completas de funcionamiento antes de entregar tu equipo con garantía.',
        },
      ];
}

export default function TechnicianDiagnosticBuilder({
  order,
  disabled = false,
  onOrderUpdated,
}: TechnicianDiagnosticBuilderProps) {
  const { locale, t } = useLanguage();
  const isPending = order.evaluationStatus === 'PENDING_EVALUATION';
  const [expanded, setExpanded] = useState<boolean>(isPending && !disabled);

  const [suspectedFault, setSuspectedFault] = useState('');
  const [technicalSummary, setTechnicalSummary] = useState('');
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM');
  const [microsolderingLikely, setMicrosolderingLikely] = useState(false);
  const [estimatedDays, setEstimatedDays] = useState('');
  const [finalPriceUsd, setFinalPriceUsd] = useState('');
  const [technicianNotes, setTechnicianNotes] = useState('');
  const [steps, setSteps] = useState<RepairProcedureStep[]>([]);
  const [parts, setParts] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const pendingNow = order.evaluationStatus === 'PENDING_EVALUATION';
    setExpanded(pendingNow && !disabled);
    setFeedback(null);

    const hasApprovedCustom =
      order.diagnostic.aiProvider === 'technician-direct-evaluation' ||
      (order.evaluationStatus && order.evaluationStatus !== 'PENDING_EVALUATION');

    setSuspectedFault(
      pendingNow && order.diagnostic.aiProvider === 'pending-technician-evaluation'
        ? ''
        : order.diagnostic.suspectedFault || ''
    );
    setTechnicalSummary(
      pendingNow && order.diagnostic.aiProvider === 'pending-technician-evaluation'
        ? ''
        : order.diagnostic.technicalSummary || ''
    );
    setSeverity(order.diagnostic.severity || 'MEDIUM');
    setMicrosolderingLikely(Boolean(order.diagnostic.microsolderingLikely));
    setEstimatedDays(
      pendingNow && order.diagnostic.aiProvider === 'pending-technician-evaluation'
        ? locale === 'en'
          ? '2 - 3 business days'
          : '2 - 3 días hábiles'
        : order.diagnostic.estimatedDays ||
            (locale === 'en' ? '2 - 3 business days' : '2 - 3 días hábiles')
    );
    setFinalPriceUsd(
      order.quote.finalPriceUsd
        ? String(order.quote.finalPriceUsd)
        : hasApprovedCustom && order.quote.minPriceUsd > 0
          ? String(order.quote.minPriceUsd)
          : ''
    );
    setTechnicianNotes(order.diagnostic.technicianNotes || '');
    setSteps(
      order.diagnostic.repairPlan && order.diagnostic.repairPlan.length > 0
        ? order.diagnostic.repairPlan.map((s) => ({ ...s }))
        : createDefaultSteps(locale)
    );
    setParts(
      order.diagnostic.requiredParts && order.diagnostic.requiredParts.length > 0
        ? [...order.diagnostic.requiredParts]
        : ['']
    );
  }, [order.orderNumber, order.updatedAt, order.evaluationStatus, disabled, locale]);

  function applyTemplate(tpl: QuickTemplate) {
    const isEn = locale === 'en';
    setSuspectedFault(isEn ? tpl.faultEn : tpl.faultEs);
    setTechnicalSummary(isEn ? tpl.summaryEn : tpl.summaryEs);
    setSeverity(tpl.severity);
    setMicrosolderingLikely(tpl.microsolderingLikely);
    setEstimatedDays(isEn ? tpl.daysEn : tpl.daysEs);
    setParts(isEn ? [...tpl.partsEn] : [...tpl.partsEs]);
    setSteps((isEn ? tpl.stepsEn : tpl.stepsEs).map((s) => ({ ...s })));
    setFeedback(null);
  }

  function updateStep(index: number, field: 'title' | 'detail', value: string) {
    setSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, [field]: value } : step))
    );
  }

  function addStep() {
    if (steps.length >= 12) return;
    setSteps((prev) => [...prev, { title: '', detail: '' }]);
  }

  function removeStep(index: number) {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== index));
  }

  function updatePart(index: number, value: string) {
    setParts((prev) => prev.map((item, i) => (i === index ? value : item)));
  }

  function addPart() {
    setParts((prev) => [...prev, '']);
  }

  function removePart(index: number) {
    setParts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleApproveEvaluation(e: React.FormEvent) {
    e.preventDefault();
    if (disabled) return;
    setFeedback(null);

    const trimmedFault = suspectedFault.trim();
    if (!trimmedFault) {
      setFeedback({
        type: 'error',
        text: t(
          'Ingresa la falla identificada antes de aprobar la evaluación.',
          'Enter the identified fault before approving the evaluation.'
        ),
      });
      return;
    }

    const trimmedSummary = technicalSummary.trim();
    if (!trimmedSummary) {
      setFeedback({
        type: 'error',
        text: t(
          'Ingresa el resumen técnico del diagnóstico.',
          'Enter the technical diagnosis summary.'
        ),
      });
      return;
    }

    const trimmedDays = estimatedDays.trim();
    if (!trimmedDays) {
      setFeedback({
        type: 'error',
        text: t(
          'Indica el tiempo estimado de reparación.',
          'Specify the estimated repair time.'
        ),
      });
      return;
    }

    const parsedPrice = Number(String(finalPriceUsd).replace(',', '.').trim());
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFeedback({
        type: 'error',
        text: t(
          'Ingresa un precio final válido en USD mayor a 0.',
          'Enter a valid final price in USD greater than 0.'
        ),
      });
      return;
    }

    const cleanedSteps = steps
      .map((s) => ({ title: s.title.trim(), detail: s.detail.trim() }))
      .filter((s) => s.title.length >= 1 && s.detail.length >= 1);

    if (cleanedSteps.length === 0) {
      setFeedback({
        type: 'error',
        text: t(
          'Agrega al menos 1 paso completo (título y descripción) de lo que se le hará al dispositivo.',
          'Add at least 1 complete step (title and description) describing what will be done to the device.'
        ),
      });
      return;
    }

    const cleanedParts = parts.map((p) => p.trim()).filter(Boolean);

    setSubmitting(true);
    try {
      const res = await apiFetch<{ order: RepairOrder; message: string }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/evaluation`,
        {
          method: 'POST',
          body: JSON.stringify({
            suspectedFault: trimmedFault,
            technicalSummary: trimmedSummary,
            severity,
            microsolderingLikely,
            estimatedDays: trimmedDays,
            requiredParts: cleanedParts,
            repairPlan: cleanedSteps,
            finalPriceUsd: parsedPrice,
            technicianNotes: technicianNotes.trim() || undefined,
          }),
        }
      );
      setFeedback({
        type: 'success',
        text: res.message,
      });
      onOrderUpdated(res.order, res.message);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'No se pudo aprobar y enviar la evaluación.',
                'Could not approve and send the evaluation.'
              ),
      });
    } finally {
      setSubmitting(false);
    }
  }

  const evalBadge =
    order.evaluationStatus === 'PENDING_EVALUATION'
      ? {
          text: t('Evaluación Pendiente', 'Pending Evaluation'),
          className: 'border-amber-300 bg-amber-100 text-amber-900',
        }
      : order.evaluationStatus === 'EVALUATION_APPROVED'
        ? {
            text: t('Evaluación Enviada · Esperando Cliente', 'Evaluation Sent · Awaiting Client'),
            className: 'border-snap-green-border bg-snap-green-soft text-snap-green-deep',
          }
        : order.evaluationStatus === 'CLIENT_REJECTED'
          ? {
              text: t('Oferta Rechazada por el Cliente', 'Offer Declined by Client'),
              className: 'border-red-200 bg-red-50 text-red-700',
            }
          : order.evaluationStatus === 'CLIENT_ACCEPTED' ||
              order.evaluationStatus === 'FULFILLMENT_CONFIRMED'
            ? {
                text: t('Oferta Aceptada por el Cliente', 'Offer Accepted by Client'),
                className: 'border-snap-green bg-snap-green text-slate-950',
              }
            : null;

  return (
    <div
      className={`rounded-2xl border bg-slate-50 p-4 transition ${
        isPending ? 'border-amber-300' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-snap-green">
            <ClipboardCheck className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                {t('Generar Diagnóstico y Evaluación Final', 'Generate Diagnosis & Final Evaluation')}
              </p>
              {evalBadge && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${evalBadge.className}`}
                >
                  {evalBadge.text}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {disabled
                ? t(
                    'Reclama esta orden desde la cola del taller para generar su diagnóstico y precio final.',
                    'Claim this order from the workshop queue to generate its diagnosis and final price.'
                  )
                : t(
                    'Define los pasos necesarios (4, 5 o más), piezas y precio final del arreglo para enviarlo al cliente.',
                    'Define as many repair steps as needed (4, 5, or more), parts, and final price to send to the client.'
                  )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-snap-green px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-50"
        >
          <Wrench className="h-3.5 w-3.5" />
          {expanded
            ? t('Ocultar Diagnóstico', 'Hide Diagnosis')
            : isPending
              ? t('Generar Diagnóstico', 'Generate Diagnosis')
              : t('Editar Diagnóstico', 'Edit Diagnosis')}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && !disabled && (
        <form onSubmit={handleApproveEvaluation} className="mt-4 space-y-4 border-t border-slate-200 pt-4">
          {/* Síntoma y fotos enviadas por el cliente */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              {t('Reporte y fotos del cliente', 'Client Report & Photos')}
            </p>
            <p className="mt-1 font-semibold text-slate-800">
              {order.device.issueDescription}
            </p>
            {order.device.photoDataUrls && order.device.photoDataUrls.length > 0 && (
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {order.device.photoDataUrls.map((src, idx) => (
                  <a
                    key={idx}
                    href={src}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-xl border border-slate-200"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`${t('Foto del cliente', 'Client photo')} ${idx + 1}`}
                      className="h-20 w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Plantillas rápidas opcionales */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold text-slate-500">
              {t('Plantillas rápidas (opcional · luego edita a tu medida):', 'Quick templates (optional · edit freely):')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:bg-snap-green-soft hover:text-snap-green-deep"
                >
                  {locale === 'en' ? tpl.labelEn : tpl.labelEs}
                </button>
              ))}
            </div>
          </div>

          {/* Falla principal + resumen */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Falla Principal Identificada *', 'Identified Primary Fault *')}
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={suspectedFault}
                onChange={(e) => setSuspectedFault(e.target.value)}
                placeholder={t(
                  'Ej. Ensamble de pantalla OLED dañado y sensor de proximidad desalineado',
                  'e.g. Damaged OLED display assembly and misaligned proximity sensor'
                )}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-snap-green"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Evaluación y alcance del servicio *', 'Assessment & Service Scope *')}
              </label>
              <textarea
                required
                minLength={5}
                rows={2}
                value={technicalSummary}
                onChange={(e) => setTechnicalSummary(e.target.value)}
                placeholder={t(
                  'Explica claramente al cliente qué encontraste y qué incluye la reparación...',
                  'Clearly explain to the client what you found and what the repair covers...'
                )}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Severidad', 'Severity')}
              </label>
              <select
                value={severity}
                onChange={(e) =>
                  setSeverity(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
              >
                <option value="LOW">{t('Baja', 'Low')}</option>
                <option value="MEDIUM">{t('Media', 'Medium')}</option>
                <option value="HIGH">{t('Alta', 'High')}</option>
                <option value="CRITICAL">{t('Crítica', 'Critical')}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Tiempo Estimado *', 'Estimated Turnaround *')}
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={estimatedDays}
                onChange={(e) => setEstimatedDays(e.target.value)}
                placeholder={t('2 - 3 días hábiles', '2 - 3 business days')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-snap-green"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={microsolderingLikely}
                  onChange={(e) => setMicrosolderingLikely(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <Cpu className="h-4 w-4 text-snap-green-dark" />
                {t('Requiere microsoldadura especializada', 'Requires specialized microsoldering')}
              </label>
            </div>
          </div>

          {/* Constructor dinámico de pasos (4, 5 o los necesarios) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  {t(
                    'Pasos de lo que se le hará al dispositivo *',
                    'Steps of what will be done to the device *'
                  )}{' '}
                  <span className="font-mono text-snap-green-dark">({steps.length})</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {t(
                    'Puedes establecer 4, 5 o todos los pasos que consideres necesarios.',
                    'You can set 4, 5, or as many steps as needed for this repair.'
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={steps.length >= 12}
                onClick={addStep}
                className="inline-flex items-center gap-1 rounded-xl border border-snap-green-border bg-snap-green-soft px-3 py-1.5 text-[11px] font-extrabold text-snap-green-deep transition hover:bg-snap-green hover:text-slate-950 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('Añadir Paso', 'Add Step')}
              </button>
            </div>

            <div className="space-y-2">
              {steps.map((stepItem, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-black text-snap-green-dark">
                      {t('PASO', 'STEP')} {String(idx + 1).padStart(2, '0')}
                    </span>
                    {steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeStep(idx)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        {t('Quitar', 'Remove')}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={stepItem.title}
                    onChange={(e) => updateStep(idx, 'title', e.target.value)}
                    placeholder={t(
                      `Título del paso ${idx + 1}...`,
                      `Step ${idx + 1} title...`
                    )}
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-snap-green"
                  />
                  <input
                    type="text"
                    required
                    value={stepItem.detail}
                    onChange={(e) => updateStep(idx, 'detail', e.target.value)}
                    placeholder={t(
                      'Descripción breve de lo que se realizará en este paso...',
                      'Brief description of what will be performed in this step...'
                    )}
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-snap-green"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Constructor dinámico de piezas y materiales */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-slate-900">
                {t('Piezas y materiales contemplados', 'Planned parts & materials')}
              </p>
              <button
                type="button"
                onClick={addPart}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-snap-green hover:text-snap-green-dark"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('Añadir Pieza', 'Add Part')}
              </button>
            </div>
            <div className="space-y-1.5">
              {parts.map((part, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={part}
                    onChange={(e) => updatePart(idx, e.target.value)}
                    placeholder={t(
                      `Ej. Módulo OEM / Adhesivo estructural / Pasta térmica`,
                      `e.g. OEM Module / Structural Adhesive / Thermal Paste`
                    )}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-snap-green"
                  />
                  {parts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePart(idx)}
                      aria-label={t('Quitar pieza', 'Remove part')}
                      className="rounded-xl border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-600 hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Precio Final del Arreglo + Nota opcional */}
          <div className="grid gap-3 rounded-2xl border-2 border-snap-green bg-white p-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-extrabold text-slate-900">
                {t('Precio Final del Arreglo (USD) *', 'Final Repair Price (USD) *')}
              </label>
              <div className="relative">
                <DollarSign className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-snap-green-dark" />
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={finalPriceUsd}
                  onChange={(e) => setFinalPriceUsd(e.target.value)}
                  placeholder="149.00"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 font-mono text-sm font-black text-slate-950 outline-none focus:border-snap-green"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {t(
                  'Este monto será el precio final que el cliente aprobará o rechazará.',
                  'This exact amount will be shown to the client as the final price to accept or decline.'
                )}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {t('Nota directa para el cliente (opcional)', 'Direct note for client (optional)')}
              </label>
              <textarea
                rows={2}
                value={technicianNotes}
                onChange={(e) => setTechnicianNotes(e.target.value)}
                placeholder={t(
                  'Observaciones adicionales o recomendaciones del técnico...',
                  'Additional technician observations or recommendations...'
                )}
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-snap-green"
              />
            </div>
          </div>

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

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-snap-green py-3.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-snap-green-dark hover:text-white disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting
              ? t('Aprobando y enviando al cliente...', 'Approving & sending to client...')
              : t(
                  'Aprobar Evaluación y Enviar Precio Final al Cliente',
                  'Approve Evaluation & Send Final Price to Client'
                )}
          </button>
        </form>
      )}

      {!expanded && order.evaluationApprovedAt && order.quote.finalPriceUsd && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-snap-green-border bg-white px-3.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <CheckCircle2 className="h-4 w-4 text-snap-green-dark" />
            {t('Evaluación aprobada:', 'Approved evaluation:')}{' '}
            <strong className="text-slate-950">
              {order.diagnostic.repairPlan?.length || 4} {t('pasos', 'steps')}
            </strong>
          </span>
          <span className="font-mono text-sm font-black text-snap-green-dark">
            ${order.quote.finalPriceUsd} USD
          </span>
        </div>
      )}
    </div>
  );
}

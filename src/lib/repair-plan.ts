import type {
  DeviceCategory,
  DiagnosticResult,
  RepairProcedureStep,
} from '@/types/snapfix';
import { getCategoryLabel } from '@/lib/stages';

export interface LocalizedDiagnosticView {
  suspectedFault: string;
  technicalSummary: string;
  requiredParts: string[];
  repairPlan: RepairProcedureStep[];
  estimatedDays: string;
}

interface CatalogPair {
  es: string;
  en: string;
}

const KNOWN_FAULTS: CatalogPair[] = [
  {
    es: 'Daño físico en puerto HDMI / USB-C con posible revisión de filtro EMI o chip retimer de video',
    en: 'Physical damage on HDMI / USB-C port with possible EMI filter or video retimer check',
  },
  {
    es: 'Corrosión por derrame de líquido y posible cortocircuito en línea principal de alimentación',
    en: 'Liquid spill corrosion with possible short circuit on the primary power rail',
  },
  {
    es: 'Panel LCD/OLED fracturado o falla en placa T-Con / circuito backlight',
    en: 'Cracked LCD/OLED panel or T-Con board / backlight circuit failure',
  },
  {
    es: 'Ensamble de pantalla OLED/LCD dañado con posible afectación al táctil',
    en: 'Damaged OLED/LCD display assembly with possible touch digitizer impact',
  },
  {
    es: 'Fallo en circuito de carga (PMIC / USB-PD) o cortocircuito en etapa de alimentación',
    en: 'Charging circuit (PMIC / USB-PD) fault or short circuit on power delivery stage',
  },
];

const KNOWN_SUMMARIES: CatalogPair[] = [
  {
    es: 'Síntomas consistentes con pines doblados o soldadura fracturada en el conector principal. Se realizará reemplazo bajo microscopio y prueba en modo diodo en taller.',
    en: 'Symptoms match bent pins or fractured solder joints on the main video connector. Our technicians will perform microscope replacement and diode-mode line testing in the lab.',
  },
  {
    es: 'El daño por líquidos requiere descontaminación en tina ultrasónica, inspección térmica y reemplazo de componentes SMD sulfatados antes de energizar la placa.',
    en: 'Liquid exposure requires ultrasonic decontamination, thermal inspection, and replacement of corroded SMD components before safely energizing the mainboard.',
  },
  {
    es: 'Daño visual en el panel principal. Incluye reemplazo completo del módulo de visualización, transferencia de sensores originales y prueba de brillo/táctil.',
    en: 'Visible damage to the main display panel. Service includes full display module replacement, transfer of original sensors, and brightness/touch calibration.',
  },
  {
    es: 'La ausencia de encendido apunta a protección por sobrecorriente o daño en el controlador de carga. Se realizará prueba de banco e inspección térmica en taller.',
    en: 'No-power symptoms point to overcurrent protection or a faulty charging controller. We will run bench measurements and thermal imaging before replacing affected components.',
  },
  {
    es: 'Estimación preliminar basada en la categoría del equipo y síntomas reportados. El técnico confirmará la cotización final tras inspección física en taller.',
    en: 'Preliminary estimate based on device category and reported symptoms. Our technician will confirm the exact repair scope and final quote after physical inspection.',
  },
  {
    es: 'Estimación preliminar basada en la categoría del equipo y síntomas reportados. El técnico confirmará el alcance exacto y la cotización final tras la inspección física en taller.',
    en: 'Preliminary estimate based on device category and reported symptoms. Our technician will confirm the exact repair scope and final quote after physical inspection.',
  },
];

const KNOWN_PARTS: CatalogPair[] = [
  {
    es: 'Puerto HDMI 2.1 / USB-C OEM',
    en: 'OEM HDMI 2.1 / USB-C Port',
  },
  {
    es: 'Filtros EMI de línea de datos',
    en: 'Data Line EMI Filters',
  },
  {
    es: 'Pasta térmica / Limpieza ultrasónica',
    en: 'Thermal Compound & Ultrasonic Board Cleaning',
  },
  {
    es: 'Baño ultrasónico y reconstrucción de pads',
    en: 'Ultrasonic Bath & Solder Pad Reconstruction',
  },
  {
    es: 'Capacitores SMD / MOSFETs de potencia',
    en: 'SMD Power Capacitors & MOSFETs',
  },
  {
    es: 'IC regulador de carga (si presenta corto)',
    en: 'Charging Regulator IC (if shorted)',
  },
  {
    es: 'Módulo Pantalla OLED OEM + Sello resistente al agua',
    en: 'OEM OLED Display Module + Water-Resistant Seal',
  },
  {
    es: 'Panel Display de reemplazo grado A+',
    en: 'Grade A+ Replacement Display Panel',
  },
  {
    es: 'Adhesivo estructural y calibración de color',
    en: 'Structural Adhesive & Color Calibration',
  },
  {
    es: 'IC controlador de energía / carga (PMIC)',
    en: 'Power / Charging Controller IC (PMIC)',
  },
  {
    es: 'Batería o fusible térmico SMD (según medición)',
    en: 'Battery or SMD Thermal Fuse (based on bench test)',
  },
  {
    es: 'Diagnóstico térmico de placa base',
    en: 'Mainboard Thermal Imaging Diagnostics',
  },
  {
    es: 'Diagnóstico a nivel componente en banco técnico',
    en: 'Component-Level Bench Diagnostics',
  },
  {
    es: 'Componentes SMD / conectores según medición',
    en: 'SMD Components / Connectors (as measured)',
  },
  {
    es: 'Mantenimiento preventivo térmico',
    en: 'Preventive Thermal Maintenance',
  },
  {
    es: 'Limpieza interna profunda y cambio de pasta térmica',
    en: 'Deep Internal Cleaning & Fresh Thermal Paste',
  },
  {
    es: 'Revisión de ventilación, puertos y estabilidad eléctrica',
    en: 'Cooling, Ports & Electrical Stability Inspection',
  },
];

function translateFromPairs(
  value: string,
  pairs: CatalogPair[],
  locale: 'es' | 'en'
): string | null {
  const normalized = value.trim().toLowerCase();
  for (const pair of pairs) {
    if (
      pair.es.toLowerCase() === normalized ||
      pair.en.toLowerCase() === normalized
    ) {
      return locale === 'en' ? pair.en : pair.es;
    }
  }
  return null;
}

export function localizeEstimatedDays(raw: string, locale: 'es' | 'en'): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (locale === 'en') {
    return trimmed
      .replace(/d[ií]as h[aá]biles/gi, 'business days')
      .replace(/d[ií]a h[aá]bil/gi, 'business day')
      .replace(/d[ií]as/gi, 'days')
      .replace(/d[ií]a/gi, 'day');
  }
  return trimmed
    .replace(/business days/gi, 'días hábiles')
    .replace(/business day/gi, 'día hábil')
    .replace(/\bdays\b/gi, 'días')
    .replace(/\bday\b/gi, 'día');
}

function detectScenario(
  diagnostic: DiagnosticResult
): 'MAINTENANCE' | 'SCREEN' | 'HDMI' | 'LIQUID' | 'POWER' | 'GENERAL' {
  const combined =
    `${diagnostic.suspectedFault} ${diagnostic.technicalSummary} ${diagnostic.requiredParts.join(' ')}`.toLowerCase();

  if (
    combined.includes('mantenimiento general') ||
    combined.includes('recurring general maintenance') ||
    combined.includes('mantenimiento recurrente') ||
    combined.includes('limpieza interna profunda')
  ) {
    return 'MAINTENANCE';
  }
  if (
    combined.includes('pantalla') ||
    combined.includes('oled') ||
    combined.includes('lcd') ||
    combined.includes('display') ||
    combined.includes('screen') ||
    combined.includes('t-con')
  ) {
    return 'SCREEN';
  }
  if (
    combined.includes('hdmi') ||
    combined.includes('puerto') ||
    combined.includes('usb-c') ||
    combined.includes('retimer') ||
    combined.includes('video connector')
  ) {
    return 'HDMI';
  }
  if (
    combined.includes('líquido') ||
    combined.includes('liquido') ||
    combined.includes('corrosión') ||
    combined.includes('liquid') ||
    combined.includes('water') ||
    combined.includes('ultrasón') ||
    combined.includes('ultrasonic decontamination')
  ) {
    return 'LIQUID';
  }
  if (
    combined.includes('pmic') ||
    combined.includes('usb-pd') ||
    combined.includes('carga') ||
    combined.includes('bater') ||
    combined.includes('alimentaci') ||
    combined.includes('power delivery') ||
    combined.includes('charging circuit')
  ) {
    return 'POWER';
  }
  return 'GENERAL';
}

/**
 * Devuelve los pasos estructurados ("Qué se le hará a tu dispositivo") siempre en el idioma activo (`es` o `en`).
 */
export function resolveRepairPlanSteps(
  diagnostic: DiagnosticResult,
  locale: 'es' | 'en'
): RepairProcedureStep[] {
  const scenario = detectScenario(diagnostic);
  const isEn = locale === 'en';

  if (scenario === 'MAINTENANCE') {
    return isEn
      ? [
          {
            title: 'Full Preventive Inspection',
            detail:
              'Verification of thermal performance, ports, power rails, and general hardware health.',
          },
          {
            title: 'Deep Internal Cleaning',
            detail:
              'Removal of dust, lint, and buildup from fans, heatsinks, and internal airflow channels.',
          },
          {
            title: 'Thermal Paste & Cooling Refresh',
            detail:
              'Application of fresh high-conductivity thermal compound and cooling contact check.',
          },
          {
            title: 'Stability Stress Test & QA',
            detail:
              'Load temperature tests and full system check before returning your device.',
          },
        ]
      : [
          {
            title: 'Inspección preventiva integral',
            detail:
              'Revisión de temperaturas, puertos, estabilidad eléctrica y estado general del equipo.',
          },
          {
            title: 'Limpieza interna profunda',
            detail:
              'Eliminación de polvo y residuos en ventiladores, disipadores y conductos de ventilación.',
          },
          {
            title: 'Renovación térmica y enfriamiento',
            detail:
              'Aplicación de pasta térmica nueva de alto rendimiento y verificación de contacto térmico.',
          },
          {
            title: 'Pruebas de estabilidad y control de calidad',
            detail:
              'Validación de temperaturas bajo carga y funcionamiento general antes de la entrega.',
          },
        ];
  }

  if (scenario === 'SCREEN') {
    return isEn
      ? [
          {
            title: 'Safe Disassembly & Frame Inspection',
            detail:
              'Precision removal of the damaged screen and inspection of frame alignment and flex connectors.',
          },
          {
            title: 'Complete Display Module Replacement',
            detail:
              'Installation of the new OEM / Grade A+ screen assembly and transfer of original sensors.',
          },
          {
            title: 'Protective Sealing & Calibration',
            detail:
              'Application of structural adhesive, water-resistant seal (when applicable), and color tuning.',
          },
          {
            title: 'Brightness, Touch & Final QA Verification',
            detail:
              'Multi-point touch, pixel uniformity, and brightness tests before sealing and returning your device.',
          },
        ]
      : [
          {
            title: 'Desmontaje seguro e inspección de chasis',
            detail:
              'Retiro controlado de la pantalla dañada y revisión del marco y flexores internos.',
          },
          {
            title: 'Reemplazo completo del módulo de pantalla',
            detail:
              'Instalación del nuevo módulo de visualización y transferencia cuidadosa de sensores originales.',
          },
          {
            title: 'Sellado estructural y calibración de color',
            detail:
              'Aplicación de adhesivo estructural, sello protector y calibración fina de imagen y táctil.',
          },
          {
            title: 'Pruebas de brillo, táctil y control de calidad',
            detail:
              'Verificación multipunto del táctil, uniformidad de brillo y validación final antes de entrega.',
          },
        ];
  }

  if (scenario === 'HDMI') {
    return isEn
      ? [
          {
            title: 'Board Disassembly & Microscope Inspection',
            detail:
              'Careful disassembly to inspect bent pins, solder pads, and nearby EMI filters.',
          },
          {
            title: 'Precision Port Microsoldering',
            detail:
              'Removal of the damaged port and installation of a reinforced OEM HDMI / USB-C connector.',
          },
          {
            title: 'Diode-Mode Signal Verification & Thermal Refresh',
            detail:
              'Testing of video lines, retimer chip stability, and fresh thermal paste application.',
          },
          {
            title: 'Live Output & Quality Assurance (QA)',
            detail:
              'Extended high-resolution video output check and full functional verification before return.',
          },
        ]
      : [
          {
            title: 'Desensamble e inspección bajo microscopio',
            detail:
              'Acceso seguro a la placa principal para revisar pines doblados, pistas y filtros EMI.',
          },
          {
            title: 'Microsoldadura de puerto OEM nuevo',
            detail:
              'Retiro del conector dañado e instalación reforzada del puerto HDMI / USB-C bajo microscopio.',
          },
          {
            title: 'Prueba en modo diodo y mantenimiento térmico',
            detail:
              'Medición de líneas de video, revisión del chip retimer y renovación de pasta térmica.',
          },
          {
            title: 'Validación de señal y control de calidad (QA)',
            detail:
              'Prueba prolongada de salida de imagen en alta resolución antes de preparar la entrega.',
          },
        ];
  }

  if (scenario === 'LIQUID') {
    return isEn
      ? [
          {
            title: 'Power Isolation & Microscopic Corrosion Audit',
            detail:
              'Immediate battery isolation and full visual mapping of every liquid-exposed circuit.',
          },
          {
            title: 'Ultrasonic Decontamination Treatment',
            detail:
              'Deep ultrasonic bath to remove oxidation and mineral residue trapped beneath ICs.',
          },
          {
            title: 'SMD Component & Trace Restoration',
            detail:
              'Replacement of corroded capacitors, MOSFETs, or power ICs and pad reconstruction.',
          },
          {
            title: 'Thermal Verification & Extended QA Testing',
            detail:
              'Controlled bench power-up with thermal camera check and complete stability testing.',
          },
        ]
      : [
          {
            title: 'Aislamiento eléctrico y mapeo microscópico',
            detail:
              'Desconexión segura de alimentación e inspección completa de las zonas afectadas por líquido.',
          },
          {
            title: 'Descontaminación en tina ultrasónica',
            detail:
              'Limpieza profunda para neutralizar corrosión y residuos minerales debajo de integrados.',
          },
          {
            title: 'Reemplazo de componentes SMD y pistas',
            detail:
              'Sustitución de capacitores, MOSFETs o reguladores sulfatados y reconstrucción de pads.',
          },
          {
            title: 'Inspección térmica y pruebas completas (QA)',
            detail:
              'Encendido controlado con cámara térmica y validación integral antes de la entrega.',
          },
        ];
  }

  if (scenario === 'POWER') {
    return isEn
      ? [
          {
            title: 'Bench Power & Thermal Diagnostics',
            detail:
              'Measurement of main voltage rails and thermal imaging to locate shorts or protection locks.',
          },
          {
            title: 'Power / Charging Controller Service',
            detail:
              'Replacement of the faulty PMIC IC, SMD thermal fuse, or degraded battery module.',
          },
          {
            title: 'Charging Negotiation & Load Testing',
            detail:
              'Validation of stable charging current, USB-PD handshake, and safe operating temperature.',
          },
          {
            title: 'Boot Cycles & Quality Assurance (QA)',
            detail:
              'Full power-cycle and stability testing to ensure reliable operation before shipping or pickup.',
          },
        ]
      : [
          {
            title: 'Diagnóstico eléctrico y térmico en banco',
            detail:
              'Medición de líneas de voltaje e inspección térmica para ubicar cortos o bloqueos de protección.',
          },
          {
            title: 'Reparación del circuito de energía / carga',
            detail:
              'Reemplazo del controlador PMIC, fusible térmico SMD o batería según las mediciones.',
          },
          {
            title: 'Verificación de carga y consumo seguro',
            detail:
              'Comprobación de corriente estable, negociación de carga y control de temperatura.',
          },
          {
            title: 'Pruebas de encendido y certificación (QA)',
            detail:
              'Ciclos completos de encendido y estabilidad antes de autorizar el envío o retiro.',
          },
        ];
  }

  return isEn
    ? [
        {
          title: 'Physical & Electrical Bench Inspection',
          detail:
            'Complete diagnostic testing to confirm the exact faulty component or module.',
        },
        {
          title: diagnostic.microsolderingLikely
            ? 'Component-Level Microsoldering & Repair'
            : 'Specialized Hardware Repair',
          detail:
            'Targeted replacement or restoration of affected connectors, chips, or internal assemblies.',
        },
        {
          title: 'Internal Cleaning & Thermal Care',
          detail:
            'Preventive cleaning and thermal conditioning to keep your device running cool and stable.',
        },
        {
          title: 'Final Quality Assurance (QA)',
          detail:
            'Full functional verification and warranty activation before returning your device.',
        },
      ]
    : [
        {
          title: 'Inspección física y eléctrica en banco',
          detail:
            'Pruebas de diagnóstico completas para confirmar con exactitud el módulo o componente afectado.',
        },
        {
          title: diagnostic.microsolderingLikely
            ? 'Reparación y microsoldadura a nivel componente'
            : 'Intervención técnica especializada de hardware',
          detail:
            'Reemplazo o restauración precisa de conectores, componentes SMD o módulos internos dañados.',
        },
        {
          title: 'Limpieza interna y mantenimiento térmico',
          detail:
            'Acondicionamiento interno preventivo para asegurar temperaturas óptimas y mayor durabilidad.',
        },
        {
          title: 'Control de calidad final (QA)',
          detail:
            'Validación integral de funciones y activación de garantía UniversSolder antes de la entrega.',
        },
      ];
}

/**
 * Localiza en tiempo real todos los textos visibles del diagnóstico cuando el usuario
 * cambia entre Español (ES) e Inglés (EN), preservando cualquier texto personalizado
 * editado manualmente por un técnico.
 */
export function localizeDiagnosticForDisplay(
  diagnostic: DiagnosticResult,
  locale: 'es' | 'en',
  device?: { category: DeviceCategory; brand: string; model: string }
): LocalizedDiagnosticView {
  // Si el diagnóstico fue creado y aprobado directamente por un técnico con sus pasos
  // personalizados (4, 5 o los que defina), respetamos exactamente su evaluación y pasos.
  if (
    diagnostic.aiProvider === 'technician-direct-evaluation' &&
    diagnostic.repairPlan &&
    diagnostic.repairPlan.length > 0
  ) {
    return {
      suspectedFault: diagnostic.suspectedFault,
      technicalSummary: diagnostic.technicalSummary,
      requiredParts: diagnostic.requiredParts,
      repairPlan: diagnostic.repairPlan,
      estimatedDays: localizeEstimatedDays(diagnostic.estimatedDays, locale),
    };
  }

  let suspectedFault =
    translateFromPairs(diagnostic.suspectedFault, KNOWN_FAULTS, locale) ??
    diagnostic.suspectedFault;

  const faultLower = diagnostic.suspectedFault.toLowerCase();
  if (
    device &&
    (faultLower.startsWith('falla electrónica interna en ') ||
      faultLower.startsWith('internal electronic fault on '))
  ) {
    suspectedFault =
      locale === 'en'
        ? `Internal electronic fault on ${getCategoryLabel(device.category, 'en')} ${device.brand} ${device.model} pending bench inspection`
        : `Falla electrónica interna en ${getCategoryLabel(device.category, 'es')} ${device.brand} ${device.model} sujeta a inspección de banco`;
  } else if (
    device &&
    (faultLower.startsWith('mantenimiento general recurrente') ||
      faultLower.startsWith('recurring general maintenance'))
  ) {
    suspectedFault =
      locale === 'en'
        ? `Recurring general maintenance — ${device.brand} ${device.model}`
        : `Mantenimiento general recurrente — ${device.brand} ${device.model}`;
  }

  const technicalSummary =
    translateFromPairs(diagnostic.technicalSummary, KNOWN_SUMMARIES, locale) ??
    diagnostic.technicalSummary;

  const requiredParts = diagnostic.requiredParts.map(
    (part) => translateFromPairs(part, KNOWN_PARTS, locale) ?? part
  );

  const repairPlan = resolveRepairPlanSteps(diagnostic, locale);
  const estimatedDays = localizeEstimatedDays(diagnostic.estimatedDays, locale);

  return {
    suspectedFault,
    technicalSummary,
    requiredParts,
    repairPlan,
    estimatedDays,
  };
}

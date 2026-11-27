import type {
  DeviceCategory,
  FulfillmentMethod,
  OrderStage,
  RepairOrder,
} from '@/types/snapfix';

export interface StageDefinition {
  key: OrderStage;
  stepNumber: number;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  description: string;
  descriptionEn: string;
  defaultTechNote: string;
  defaultTechNoteEn: string;
}

/**
 * Etapas base (6 pasos · compatibilidad general y filtros del taller).
 * Para mostrar las etapas exactas de cada modalidad de entrega, usar
 * `getStagesForFulfillment(order.fulfillmentMethod)`.
 */
export const ORDER_STAGES: StageDefinition[] = [
  {
    key: 'ORDER_CREATED',
    stepNumber: 1,
    label: 'Orden creada / Etiqueta generada',
    labelEn: 'Order Created / Label Generated',
    shortLabel: 'Orden Creada',
    shortLabelEn: 'Order Created',
    description:
      'Tu orden UniversSolder fue registrada correctamente. Lista para entrega en taller, recogida local o envío UPS.',
    descriptionEn:
      'Your UniversSolder order has been registered. Ready for workshop drop-off, local pickup, or UPS shipping.',
    defaultTechNote: 'Orden registrada en el sistema UniversSolder.',
    defaultTechNoteEn: 'Order registered in the UniversSolder system.',
  },
  {
    key: 'IN_TRANSIT_RECEIVED',
    stepNumber: 2,
    label: 'En proceso de recogida / En tránsito',
    labelEn: 'Pickup in Progress / In Transit',
    shortLabel: 'En Recogida / Tránsito',
    shortLabelEn: 'Pickup / Transit',
    description:
      'Tu dispositivo está en proceso de recogida local o en tránsito UPS rumbo al taller UniversSolder.',
    descriptionEn:
      'Your device is being picked up locally or is in UPS transit toward the UniversSolder workshop.',
    defaultTechNote: 'Dispositivo en proceso de recogida / tránsito rumbo al taller UniversSolder.',
    defaultTechNoteEn: 'Device in pickup / transit toward the UniversSolder workshop.',
  },
  {
    key: 'TECHNICAL_DIAGNOSIS',
    stepNumber: 3,
    label: 'En cola de reparación',
    labelEn: 'In Repair Queue',
    shortLabel: 'En Cola de Reparación',
    shortLabelEn: 'In Repair Queue',
    description:
      'Tu dispositivo llegó al taller y quedó marcado en espera de reparación. Permanecerá en la cola hasta que iniciemos el trabajo.',
    descriptionEn:
      'Your device arrived at the workshop and is marked as awaiting repair. It will stay in the queue until technical work begins.',
    defaultTechNote:
      'El equipo llegó al taller y fue marcado en espera de reparación (en cola de reparación).',
    defaultTechNoteEn:
      'Device arrived at the workshop and was marked as awaiting repair (in repair queue).',
  },
  {
    key: 'AWAITING_APPROVAL',
    stepNumber: 4,
    label: 'Estamos trabajando en su dispositivo',
    labelEn: 'We are working on your device',
    shortLabel: 'En Reparación',
    shortLabelEn: 'In Repair',
    description:
      'Nuestro técnico está trabajando activamente en la reparación de tu dispositivo en el banco técnico.',
    descriptionEn:
      'Our technician is actively working on repairing your device at the technical workbench.',
    defaultTechNote: 'Nuestro técnico ya está trabajando activamente en su dispositivo.',
    defaultTechNoteEn: 'Our technician is actively working on your device.',
  },
  {
    key: 'REPAIR_COMPLETED_QA',
    stepNumber: 5,
    label: 'Reparación completada / Prueba de calidad',
    labelEn: 'Repair Completed / Quality Testing',
    shortLabel: 'Completado / QA',
    shortLabelEn: 'Completed / QA',
    description:
      'Reparación finalizada. Ejecutando pruebas de funcionamiento y control de calidad antes de la entrega.',
    descriptionEn:
      'Repair completed. Running functional tests and quality assurance checks before delivery.',
    defaultTechNote:
      'Reparación completada. El equipo superó las pruebas de calidad (QA).',
    defaultTechNoteEn:
      'Repair completed. Device passed quality assurance (QA) testing.',
  },
  {
    key: 'READY_OR_SHIPPED',
    stepNumber: 6,
    label: 'Entrega / Pago',
    labelEn: 'Delivery / Payment',
    shortLabel: 'Entrega / Pago',
    shortLabelEn: 'Delivery / Payment',
    description:
      'Tu equipo está reparado y listo para entrega, cobro final y emisión de tu recibo oficial.',
    descriptionEn:
      'Your device is repaired and ready for delivery, final payment, and official receipt issuance.',
    defaultTechNote: 'Orden lista en Entrega / Pago.',
    defaultTechNoteEn: 'Order ready for Delivery / Payment.',
  },
];

/**
 * Etapas específicas para Retiro y Entrega Local (6 etapas + anuncio final Entregado / Finalizado).
 */
const LOCAL_PICKUP_STAGES: StageDefinition[] = [
  {
    ...ORDER_STAGES[0],
    stepNumber: 1,
    description:
      'Tu orden fue creada correctamente y está lista para coordinar la recogida en tu domicilio.',
    descriptionEn:
      'Your order has been created and is ready to coordinate pickup at your address.',
  },
  {
    key: 'IN_TRANSIT_RECEIVED',
    stepNumber: 2,
    label: 'En proceso de recogida',
    labelEn: 'Pickup in Progress',
    shortLabel: 'En Proceso de Recogida',
    shortLabelEn: 'Pickup in Progress',
    description:
      'Nuestro técnico está recogiendo tu dispositivo en la dirección acordada en dirección hacia el taller.',
    descriptionEn:
      'Our technician is picking up your device at the agreed address on the way to the workshop.',
    defaultTechNote: 'Equipo en proceso de recogida local rumbo al taller UniversSolder.',
    defaultTechNoteEn: 'Device pickup in progress heading to the UniversSolder workshop.',
  },
  {
    ...ORDER_STAGES[2],
    stepNumber: 3,
  },
  {
    ...ORDER_STAGES[3],
    stepNumber: 4,
  },
  {
    ...ORDER_STAGES[4],
    stepNumber: 5,
  },
  {
    ...ORDER_STAGES[5],
    stepNumber: 6,
    label: 'Entrega / Pago',
    labelEn: 'Delivery / Payment',
    shortLabel: 'Entrega / Pago',
    shortLabelEn: 'Delivery / Payment',
    description:
      'Nuestro técnico va rumbo a tu domicilio para entregar tu equipo, recibir el pago con firma y emitir tu recibo oficial.',
    descriptionEn:
      'Our technician is heading to your address to deliver your device, collect payment with signature, and issue your official receipt.',
    defaultTechNote: 'Equipo en camino para Entrega / Pago en domicilio del cliente.',
    defaultTechNoteEn: 'Device on the way for Delivery / Payment at client home.',
  },
];

/**
 * Etapas específicas para Envío Nacional UPS (6 etapas + anuncio final Entregado / Finalizado).
 */
const UPS_SHIPPING_STAGES: StageDefinition[] = [
  {
    ...ORDER_STAGES[0],
    stepNumber: 1,
    description:
      'Tu orden y etiqueta prepagada UPS fueron generadas. Lista para despachar hacia el taller.',
    descriptionEn:
      'Your order and prepaid UPS label have been generated. Ready to ship to the workshop.',
  },
  {
    key: 'IN_TRANSIT_RECEIVED',
    stepNumber: 2,
    label: 'Envío en tránsito hacia el taller',
    labelEn: 'Shipment in Transit to Workshop',
    shortLabel: 'En Tránsito UPS',
    shortLabelEn: 'UPS in Transit',
    description:
      'Tu paquete viaja por UPS rumbo al taller UniversSolder.',
    descriptionEn:
      'Your package is traveling via UPS toward the UniversSolder workshop.',
    defaultTechNote: 'Paquete UPS en tránsito hacia el taller UniversSolder.',
    defaultTechNoteEn: 'UPS package in transit toward the UniversSolder workshop.',
  },
  {
    ...ORDER_STAGES[2],
    stepNumber: 3,
  },
  {
    ...ORDER_STAGES[3],
    stepNumber: 4,
  },
  {
    ...ORDER_STAGES[4],
    stepNumber: 5,
  },
  {
    ...ORDER_STAGES[5],
    stepNumber: 6,
    label: 'Entrega / Pago',
    labelEn: 'Delivery / Payment',
    shortLabel: 'Entrega / Pago',
    shortLabelEn: 'Delivery / Payment',
    description:
      'Tu equipo está reparado y listo para entrega / despacho UPS, pago final y recibo oficial.',
    descriptionEn:
      'Your device is repaired and ready for UPS delivery, final payment, and official receipt.',
    defaultTechNote: 'Equipo listo para Entrega / Pago y despacho por UPS.',
    defaultTechNoteEn: 'Device ready for Delivery / Payment and UPS return shipment.',
  },
];

/**
 * Etapas específicas para Visita en el Taller (6 etapas + anuncio final Entregado / Finalizado).
 * Etapa 2 muestra la visita / entrega directa en recepción con su animación del camino al taller.
 */
const WORKSHOP_DROPOFF_STAGES: StageDefinition[] = [
  {
    ...ORDER_STAGES[0],
    stepNumber: 1,
    description:
      'Tu orden fue creada correctamente y está lista para evaluación y entrega directa en nuestro taller.',
    descriptionEn:
      'Your order has been created and is ready for evaluation and direct drop-off at our workshop.',
  },
  {
    key: 'IN_TRANSIT_RECEIVED',
    stepNumber: 2,
    label: 'Visita en el taller / Entrega en recepción',
    labelEn: 'Workshop Visit / Drop-off at Reception',
    shortLabel: 'Visita al Taller',
    shortLabelEn: 'Workshop Visit',
    description:
      'Tu diagnóstico fue aprobado. Trae tu dispositivo a recepción de nuestro taller para ingresarlo a la cola de reparación.',
    descriptionEn:
      'Your diagnosis has been approved. Bring your device to our workshop reception to check it into the repair queue.',
    defaultTechNote: 'Esperando entrega presencial del dispositivo en recepción del taller UniversSolder.',
    defaultTechNoteEn: 'Awaiting in-person device drop-off at UniversSolder workshop reception.',
  },
  {
    ...ORDER_STAGES[2],
    stepNumber: 3,
  },
  {
    ...ORDER_STAGES[3],
    stepNumber: 4,
  },
  {
    ...ORDER_STAGES[4],
    stepNumber: 5,
  },
  {
    ...ORDER_STAGES[5],
    stepNumber: 6,
    label: 'Entrega / Pago',
    labelEn: 'Delivery / Payment',
    shortLabel: 'Entrega / Pago',
    shortLabelEn: 'Delivery / Payment',
    description:
      'Tu equipo está reparado, probado y listo para Entrega / Pago en nuestro taller con firma y recibo oficial.',
    descriptionEn:
      'Your device is repaired, tested, and ready for Delivery / Payment at our workshop with signature and official receipt.',
    defaultTechNote: 'Equipo listo para Entrega / Pago en taller.',
    defaultTechNoteEn: 'Device ready for Delivery / Payment at the workshop.',
  },
];

export const STAGE_INDEX_MAP: Record<OrderStage, number> = ORDER_STAGES.reduce(
  (acc, item, index) => {
    acc[item.key] = index;
    return acc;
  },
  {} as Record<OrderStage, number>
);

/**
 * Devuelve las etapas exactas correspondientes a la modalidad de entrega de la orden.
 */
export function getStagesForFulfillment(
  method?: FulfillmentMethod
): StageDefinition[] {
  if (method === 'LOCAL_PICKUP') return LOCAL_PICKUP_STAGES;
  if (method === 'UPS_SHIPPING') return UPS_SHIPPING_STAGES;
  if (method === 'OMAHA_DROPOFF') return WORKSHOP_DROPOFF_STAGES;
  return ORDER_STAGES;
}

export function getStageDefinition(
  stage: OrderStage,
  method?: FulfillmentMethod
): StageDefinition {
  const list = getStagesForFulfillment(method);
  const direct = list.find((s) => s.key === stage);
  if (direct) return direct;

  return ORDER_STAGES[STAGE_INDEX_MAP[stage] ?? 0];
}

export function getStageProgress(
  stage: OrderStage,
  method?: FulfillmentMethod
): {
  index: number;
  stepNumber: number;
  total: number;
  stageDef: StageDefinition;
} {
  const list = getStagesForFulfillment(method);
  let index = list.findIndex((s) => s.key === stage);
  if (index === -1) {
    index = 0;
  }
  const stageDef = list[index] ?? list[0];
  return {
    index,
    stepNumber: stageDef.stepNumber,
    total: list.length,
    stageDef,
  };
}

export function getNextStage(
  current: OrderStage,
  method?: FulfillmentMethod
): OrderStage | null {
  const list = getStagesForFulfillment(method);
  const { index } = getStageProgress(current, method);
  if (index < 0 || index >= list.length - 1) {
    return null;
  }
  return list[index + 1].key;
}

export function getPreviousStage(
  current: OrderStage,
  method?: FulfillmentMethod
): OrderStage | null {
  const list = getStagesForFulfillment(method);
  const { index } = getStageProgress(current, method);
  if (index <= 0) {
    return null;
  }
  return list[index - 1].key;
}

/**
 * Etiqueta clara en ES/EN para el botón principal de avance de etapa en el taller.
 */
export function getAdvanceStageButtonLabel(
  nextStage: OrderStage,
  method: FulfillmentMethod | undefined,
  locale: 'es' | 'en'
): string {
  const { stepNumber } = getStageProgress(nextStage, method);
  if (nextStage === 'IN_TRANSIT_RECEIVED') {
    if (method === 'LOCAL_PICKUP') {
      return locale === 'en'
        ? `Start Pickup Process (Stage ${stepNumber})`
        : `Iniciar Proceso de Recogida (Etapa ${stepNumber})`;
    }
    if (method === 'OMAHA_DROPOFF') {
      return locale === 'en'
        ? `Mark Workshop Drop-off Pending (Stage ${stepNumber})`
        : `Pasar a Visita en Taller (Etapa ${stepNumber})`;
    }
    return locale === 'en'
      ? `Mark UPS Shipment in Transit (Stage ${stepNumber})`
      : `Marcar Envío en Tránsito UPS (Etapa ${stepNumber})`;
  }
  if (nextStage === 'TECHNICAL_DIAGNOSIS') {
    return locale === 'en'
      ? `Move to Repair Queue (Stage ${stepNumber})`
      : `Marcar en Cola de Reparación (Etapa ${stepNumber})`;
  }
  if (nextStage === 'AWAITING_APPROVAL') {
    return locale === 'en'
      ? `Start Working on Device (Stage ${stepNumber})`
      : `Pasar a Trabajando en Dispositivo (Etapa ${stepNumber})`;
  }
  if (nextStage === 'REPAIR_COMPLETED_QA') {
    return locale === 'en'
      ? `Mark Completed / QA (Stage ${stepNumber})`
      : `Marcar Reparación Completada / QA (Etapa ${stepNumber})`;
  }
  if (nextStage === 'READY_OR_SHIPPED') {
    return locale === 'en'
      ? `Move to Delivery / Payment (Stage ${stepNumber})`
      : `Pasar a Entrega / Pago (Etapa ${stepNumber})`;
  }
  return locale === 'en'
    ? `Advance to Stage ${stepNumber}`
    : `Avanzar a Etapa ${stepNumber}`;
}

export interface DeviceCategoryMeta {
  key: DeviceCategory;
  label: string;
  labelEn: string;
  examples: string;
  estimatedWeightLbs: number;
}

export const DEVICE_CATEGORIES: DeviceCategoryMeta[] = [
  {
    key: 'CONSOLE',
    label: 'Consola',
    labelEn: 'Console',
    examples: 'PS5, Xbox Series X, Nintendo Switch, Steam Deck',
    estimatedWeightLbs: 9.5,
  },
  {
    key: 'LAPTOP',
    label: 'Laptop',
    labelEn: 'Laptop',
    examples: 'MacBook Pro/Air, Dell XPS, ThinkPad, ROG',
    estimatedWeightLbs: 6.0,
  },
  {
    key: 'MOTHERBOARD',
    label: 'Placa Base / GPU',
    labelEn: 'Motherboard / GPU',
    examples: 'ASUS, MSI, Gigabyte, RTX/RX Graphics Cards',
    estimatedWeightLbs: 4.5,
  },
  {
    key: 'MONITOR',
    label: 'Monitor',
    labelEn: 'Monitor',
    examples: 'LG UltraGear, Samsung Odyssey, Dell UltraSharp',
    estimatedWeightLbs: 14.0,
  },
  {
    key: 'SMARTPHONE',
    label: 'Smartphone',
    labelEn: 'Smartphone',
    examples: 'iPhone 13-16 Pro, Samsung Galaxy S/Fold, Pixel',
    estimatedWeightLbs: 1.5,
  },
];

export function getCategoryLabel(
  category: DeviceCategory,
  locale: 'es' | 'en' = 'es'
): string {
  const found = DEVICE_CATEGORIES.find((item) => item.key === category);
  if (!found) return category;
  return locale === 'en' ? found.labelEn : found.label;
}

/**
 * Identifica notas internas de asignación/desasignación en statusHistory
 * que no deben mostrarse en la línea de tiempo del cliente.
 */
export function isInternalAssignmentNote(note?: string): boolean {
  const cleaned = (note || '').trim().toLowerCase();
  if (!cleaned) return false;
  return (
    cleaned.startsWith('orden desasignada') ||
    cleaned.startsWith('orden asignada al técnico') ||
    cleaned.startsWith('orden asignada al tecnico') ||
    cleaned.startsWith('orden reclamada por el técnico') ||
    cleaned.startsWith('orden reclamada por el tecnico') ||
    cleaned.startsWith('order unassigned') ||
    cleaned.startsWith('order assigned to') ||
    cleaned.startsWith('order claimed by')
  );
}

/**
 * Devuelve el nombre del técnico visible para la orden:
 * - Si hay un técnico asignado actualmente, devuelve ese nombre.
 * - Si se desasignó temporalmente mientras se establece uno nuevo, mantiene el
 *   nombre del último técnico asignado (con respaldo desde historial para órdenes previas).
 * - Al asignarse un técnico nuevo, se actualiza de inmediato en toda la orden.
 */
export function getDisplayTechnicianName(order: RepairOrder): string | undefined {
  const active = order.assignedTechnicianName?.trim();
  if (active) return active;

  const sticky = order.lastAssignedTechnicianName?.trim();
  if (sticky) return sticky;

  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const evt = history[i];
    const match = evt?.note?.match(
      /orden\s+(?:asignada\s+al|reclamada\s+por\s+el)\s+t[eé]cnico\s+(.+?)\.?$/i
    );
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  const evalTech = order.evaluationApprovedByName?.trim();
  if (evalTech) return evalTech;

  const localTech = order.localPickup?.technicianAcceptedByName?.trim();
  if (localTech) return localTech;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const evt = history[i];
    if (evt?.actorRole === 'TECHNICIAN' && evt.actorName?.trim()) {
      return evt.actorName.trim();
    }
  }

  return undefined;
}

/**
 * Localiza las notas generadas por el sistema dentro de `statusHistory` para que
 * la Línea de Tiempo cambie correctamente entre Español e Inglés (incluso en órdenes
 * existentes guardadas en la base de datos).
 */
export function localizeStatusEventNote(
  note: string,
  stage: OrderStage,
  locale: 'es' | 'en',
  method?: FulfillmentMethod
): string {
  const cleaned = note.trim().replace(/SnapFix/gi, 'UniversSolder');
  if (!cleaned) {
    const def = getStageDefinition(stage, method);
    return locale === 'en' ? def.descriptionEn : def.description;
  }

  // Normaliza notas heredadas que mencionaban "código de barras" o "microsoldadura"
  if (/^Orden registrada en el sistema UniversSolder/i.test(cleaned)) {
    return locale === 'en'
      ? 'Order registered in the UniversSolder system.'
      : 'Orden registrada en el sistema UniversSolder.';
  }
  if (
    /^Código de barras escaneado en recepción/i.test(cleaned) ||
    /^Equipo recibido e ingresado en recepción/i.test(cleaned)
  ) {
    const def = getStageDefinition(stage, method);
    return locale === 'en' ? def.defaultTechNoteEn : def.defaultTechNote;
  }
  if (/^Equipo asignado a estación de diagnóstico/i.test(cleaned)) {
    return locale === 'en'
      ? 'Device arrived at the workshop and was marked as awaiting repair (in repair queue).'
      : 'El equipo llegó al taller y fue marcado en espera de reparación (en cola de reparación).';
  }

  if (locale !== 'en') {
    return cleaned;
  }

  // 1. Coincidencia exacta con defaultTechNote de cualquier etapa (base o por modalidad)
  const allDefs = [
    ...ORDER_STAGES,
    ...LOCAL_PICKUP_STAGES,
    ...UPS_SHIPPING_STAGES,
    ...WORKSHOP_DROPOFF_STAGES,
  ];
  for (const def of allDefs) {
    if (cleaned === def.defaultTechNote) {
      return def.defaultTechNoteEn;
    }
  }

  // 2. Notas anteriores de etapa 2 / 4 / 5 / 6
  if (/^El equipo llegó al taller y fue marcado en espera de reparación/i.test(cleaned)) {
    return 'Device arrived at the workshop and was marked as awaiting repair (in repair queue).';
  }
  if (/^Equipo en proceso de recogida local/i.test(cleaned)) {
    return 'Device pickup in progress heading to the UniversSolder workshop.';
  }
  if (/^Paquete UPS en tránsito hacia el taller/i.test(cleaned)) {
    return 'UPS package in transit toward the UniversSolder workshop.';
  }
  if (/^Nuestro técnico ya está trabajando activamente en su dispositivo/i.test(cleaned)) {
    return 'Our technician is actively working on your device.';
  }
  if (/^Diagnóstico completado\. Esperando confirmación/i.test(cleaned)) {
    return 'Our technician is actively working on your device.';
  }
  if (/^Reparación exitosa\. Equipo superó pruebas/i.test(cleaned)) {
    return 'Repair completed. Device passed quality assurance (QA) testing.';
  }
  if (/^Orden finalizada\. Equipo empaquetado/i.test(cleaned)) {
    return 'Order completed. Device ready for delivery.';
  }

  // 3. Creación de orden / solicitud de evaluación
  if (/^Solicitud enviada para evaluación técnica directa/i.test(cleaned)) {
    return 'Request submitted for direct technical evaluation at the workshop. Waiting for a technician to review and build your diagnosis.';
  }
  const upsCreated = cleaned.match(
    /^Orden creada con etiqueta prepagada UPS \(([^)]+)\) hacia (.+?)\.?$/i
  );
  if (upsCreated) {
    return `Order created with prepaid UPS label (${upsCreated[1]}) to ${upsCreated[2]}.`;
  }
  const localCreated = cleaned.match(
    /^Orden creada para entrega \/ retiro en punto de recogida local \(([^)]+)\)\.?$/i
  );
  if (localCreated) {
    return `Order created for local pickup & delivery (${localCreated[1]}).`;
  }
  const workshopCreated = cleaned.match(
    /^Orden creada para visita y entrega directa en taller \(([^)]+)\)\.?$/i
  );
  if (workshopCreated) {
    return `Order created for direct workshop visit & drop-off (${workshopCreated[1]}).`;
  }

  // 4. Evaluación técnica aprobada
  const evalApproved = cleaned.match(
    /^Evaluación técnica aprobada por (.+?) \((\d+) pasos · Precio final: \$([\d.,]+) USD\)\. Esperando respuesta del cliente\.?$/i
  );
  if (evalApproved) {
    return `Technical evaluation approved by ${evalApproved[1]} (${evalApproved[2]} steps · Final price: $${evalApproved[3]} USD). Awaiting client response.`;
  }

  // 5. Decisión del cliente sobre la evaluación / cotización
  const clientApproved = cleaned.match(
    /^Cliente aprobó la evaluación y precio final(?: de \$([\d.,]+) USD)?\. Reparación autorizada\.?$/i
  );
  if (clientApproved) {
    return clientApproved[1]
      ? `Client approved the evaluation and final price of $${clientApproved[1]} USD. Repair authorized.`
      : 'Client approved the evaluation and final price. Repair authorized.';
  }
  if (/^Cliente rechazó la oferta de reparación/i.test(cleaned)) {
    return 'Client declined the repair offer.';
  }

  // 6. Confirmación / cambio de método de entrega / envío
  const upsChanged = cleaned.match(
    /^Cliente cambió el método de entrega a Envío Nacional UPS \(([^)]+)\)\.?$/i
  );
  if (upsChanged) {
    return `Client changed delivery method to UPS Ground Shipping (${upsChanged[1]}).`;
  }
  const localChanged = cleaned.match(
    /^Cliente cambió el método de entrega a Retiro y Entrega Local \(Recogida: (.+?) · Entrega: (.+?)\)\. Esperando tarifa del técnico\.?$/i
  );
  if (localChanged) {
    return `Client changed delivery method to Local Pickup & Delivery (Pickup: ${localChanged[1]} · Delivery: ${localChanged[2]}). Awaiting technician fee.`;
  }
  const workshopChanged = cleaned.match(
    /^Cliente cambió el método de entrega a Visita en el Taller \(([^)]+)\)\.?$/i
  );
  if (workshopChanged) {
    return `Client changed delivery method to Workshop Visit (${workshopChanged[1]}).`;
  }
  const upsConfirmed = cleaned.match(
    /^Cliente confirmó entrega vía UPS Ground \(([^)]+)\) tras aprobar el precio final\.?$/i
  );
  if (upsConfirmed) {
    return `Client confirmed delivery via UPS Ground (${upsConfirmed[1]}) after approving the final price.`;
  }
  const localRequested = cleaned.match(
    /^Cliente solicitó Retiro y Entrega Local \(Recogida: (.+?) · Entrega: (.+?)\)\. Esperando tarifa del técnico\.?$/i
  );
  if (localRequested) {
    return `Client requested Local Pickup & Delivery (Pickup: ${localRequested[1]} · Delivery: ${localRequested[2]}). Awaiting technician fee.`;
  }
  const workshopConfirmed = cleaned.match(
    /^Cliente confirmó visita directa en taller \(([^)]+)\)\.?$/i
  );
  if (workshopConfirmed) {
    return `Client confirmed direct workshop visit (${workshopConfirmed[1]}).`;
  }

  // 6B. Retroceso de etapa por el técnico y registro de rastreo UPS
  const upsTrackingSubmitted = cleaned.match(
    /^Cliente registró número de rastreo UPS \(([^)]+)\)\. Paquete enviado hacia el taller/i
  );
  if (upsTrackingSubmitted) {
    return `Client submitted UPS tracking number (${upsTrackingSubmitted[1]}). Package shipped toward the UniversSolder workshop.`;
  }
  if (/^Número de rastreo UPS restablecido por /i.test(cleaned)) {
    return 'UPS tracking number reset by workshop staff. Delivery method can be updated again.';
  }
  const stageReverted = cleaned.match(/^Etapa regresada a:\s*(.+?)\.?$/i);
  if (stageReverted) {
    const def = getStageDefinition(stage, method);
    return `Stage reverted to: ${def.labelEn}.`;
  }
  if (/^Regresado a sub-etapa de ida a recoger el dispositivo/i.test(cleaned)) {
    return 'Reverted to outbound device pickup sub-stage.';
  }

  // 7. Acuerdo de Recogida y Entrega Local
  const localFeeSet = cleaned.match(
    /^(.+?) estableció y aceptó la tarifa de Recogida y Entrega Local \(\$([\d.,]+) USD\)\. Esperando aceptación del cliente\.?$/i
  );
  if (localFeeSet) {
    return `${localFeeSet[1]} set and accepted the Local Pickup & Delivery fee ($${localFeeSet[2]} USD). Awaiting client acceptance.`;
  }
  const localMutual = cleaned.match(
    /^Acuerdo mutuo confirmado para Recogida y Entrega Local \(tarifa: \$([\d.,]+) USD\)\./i
  );
  if (localMutual) {
    return `Local pickup confirmed (fee: $${localMutual[1]} USD). On the way to the workshop.`;
  }
  const localConfirmedEnRoute = cleaned.match(
    /^Recogida local confirmada \(tarifa: \$([\d.,]+) USD\)\./i
  );
  if (localConfirmedEnRoute) {
    return `Local pickup confirmed (fee: $${localConfirmedEnRoute[1]} USD). Technician heading out to pick up your device.`;
  }
  if (/^Dispositivo recogido en el domicilio del cliente/i.test(cleaned)) {
    return 'Device picked up at the client address. Returning to the UniversSolder workshop.';
  }
  if (/^Cliente rechazó la tarifa de Recogida y Entrega Local/i.test(cleaned)) {
    return 'Client declined the Local Pickup & Delivery fee. Another method or updated addresses can be chosen.';
  }

  // 8. Confirmación de recepción / entrega
  const clientReceived = cleaned.match(
    /^Recepción confirmada por el cliente \(([^)]+)\)\./i
  );
  if (clientReceived) {
    return `Receipt confirmed by client (${clientReceived[1]}). Order marked as delivered & completed.`;
  }
  const staffReceived = cleaned.match(
    /^Entrega \/ recepción confirmada por (.+?)\./i
  );
  if (staffReceived) {
    return `Delivery confirmed by ${staffReceived[1]}. Order marked as delivered & completed.`;
  }

  // 9. Mantenimiento y citas
  const apptBooked = cleaned.match(
    /^Cliente agendó cita de mantenimiento general para el ([^\s(]+) \(([^)]+)\)\.?$/i
  );
  if (apptBooked) {
    return `Client scheduled a general maintenance appointment for ${apptBooked[1]} (${apptBooked[2]}).`;
  }
  const recurringSpawned = cleaned.match(
    /^Nueva orden recurrente de mantenimiento ([A-Z0-9-]+) enviada a la cola global del taller\.?$/i
  );
  if (recurringSpawned) {
    return `New recurring maintenance order ${recurringSpawned[1]} sent to the workshop queue.`;
  }
  if (/^Mantenimiento recurrente activado/i.test(cleaned)) {
    return 'Recurring maintenance enabled by the client.';
  }
  if (/^Mantenimiento recurrente desactivado/i.test(cleaned)) {
    return 'Recurring maintenance disabled by the client.';
  }

  // 10. Modificación / Archivo / Garantía
  const masterEdit = cleaned.match(
    /^Datos de la orden modificados con autorización de PIN Admin Máster \(([^)]+)\)\.?$/i
  );
  if (masterEdit) {
    return `Order details updated with Master Admin PIN authorization (${masterEdit[1]}).`;
  }
  if (/^Orden archivada/i.test(cleaned)) {
    return 'Order archived.';
  }
  if (/^Orden restaurada/i.test(cleaned)) {
    return 'Order restored to the active queue.';
  }
  if (/^Garantía anulada/i.test(cleaned)) {
    return 'Warranty voided by workshop administration.';
  }
  if (/^Garantía actualizada/i.test(cleaned) || /^Garantía configurada/i.test(cleaned)) {
    return 'Warranty and payment receipt updated by workshop administration.';
  }

  return cleaned;
}

export type UserRole = 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN' | 'ADMIN';

export type AuthProviderType = 'email' | 'google' | 'phone' | 'anonymous';

export type DeviceCategory =
  | 'CONSOLE'
  | 'LAPTOP'
  | 'MOTHERBOARD'
  | 'MONITOR'
  | 'SMARTPHONE';

export type FulfillmentMethod = 'UPS_SHIPPING' | 'LOCAL_PICKUP' | 'OMAHA_DROPOFF';

export type OrderStage =
  | 'ORDER_CREATED'
  | 'IN_TRANSIT_RECEIVED'
  | 'TECHNICAL_DIAGNOSIS'
  | 'AWAITING_APPROVAL'
  | 'REPAIR_COMPLETED_QA'
  | 'READY_OR_SHIPPED';

export type QuoteStatus = 'ESTIMATED' | 'AWAITING_CLIENT' | 'APPROVED' | 'REJECTED';

export type OrderEvaluationStatus =
  | 'PENDING_EVALUATION'
  | 'EVALUATION_APPROVED'
  | 'CLIENT_ACCEPTED'
  | 'CLIENT_REJECTED'
  | 'FULFILLMENT_CONFIRMED';

export type ScanMethod = 'SYSTEM' | 'BARCODE_SCANNER' | 'CAMERA_SCAN' | 'MANUAL';

export interface UserProfile {
  id: string;
  firebaseUid?: string;
  email: string;
  name: string;
  phone?: string;
  phoneVerified?: boolean;
  role: UserRole;
  authProvider: AuthProviderType;
  avatarUrl?: string;
  specialty?: string;
  isActive?: boolean;
  emailVerified?: boolean;
  masterConfigured?: boolean;
  pinLastUpdatedAt?: string;
  createdAt: string;
}

export interface WebPushVapidConfig {
  publicKey: string;
  privateKeyEncrypted: string;
  subject: string;
  createdAt: string;
}

export interface WebPushSubscriptionRecord {
  id: string;
  userId: string;
  role: UserRole;
  userName?: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceInfo {
  category: DeviceCategory;
  brand: string;
  model: string;
  serialNumber?: string;
  issueDescription: string;
  photoDataUrls: string[];
}

export interface RepairProcedureStep {
  title: string;
  detail: string;
}

export interface DiagnosticResult {
  aiProvider: string;
  isDemoFallback: boolean;
  suspectedFault: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidenceScore: number;
  requiredParts: string[];
  technicalSummary: string;
  repairPlan?: RepairProcedureStep[];
  microsolderingLikely: boolean;
  minPriceUsd: number;
  maxPriceUsd: number;
  estimatedDays: string;
  technicianNotes?: string;
}

export interface RepairQuote {
  minPriceUsd: number;
  maxPriceUsd: number;
  finalPriceUsd?: number;
  estimatedDays: string;
  status: QuoteStatus;
  approvedAt?: string;
}

export interface UpsDispatchInfo {
  trackingNumber: string;
  dispatchedAt: string;
  dispatchedById?: string;
  dispatchedByName?: string;
}

export interface UpsShippingLabelData {
  orderNumber: string;
  barcodeId: string;
  carrier: 'UPS';
  serviceLevel: string;
  upsTrackingNumber: string;
  upsRoutingCode: string;
  weightLbs: number;
  fromName: string;
  fromAddress: string;
  fromCityStateZip: string;
  toFacilityName: string;
  toAddress: string;
  toCityStateZip: string;
  isPrepaid: boolean;
  generatedAt: string;
}

export interface OrderStatusEvent {
  id: string;
  orderNumber: string;
  barcodeId: string;
  stage: OrderStage;
  note: string;
  /** Marca comentarios extras añadidos al historial (ej. consultas de otros técnicos o notas internas) */
  isExtraComment?: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
  scannedVia: ScanMethod;
  createdAt: string;
}

export interface ShippingAddress {
  streetAddress: string;
  city: string;
  state: string;
  zipCode: string;
}

export interface LocalPickupAddress extends ShippingAddress {
  referenceNotes?: string;
}

export type LocalPickupAgreementStatus =
  | 'AWAITING_TECH_QUOTE'
  | 'AWAITING_CLIENT_ACCEPTANCE'
  | 'MUTUALLY_ACCEPTED'
  | 'DECLINED';

export interface LocalPickupDetails {
  pickupAddress: LocalPickupAddress;
  deliveryAddress: LocalPickupAddress;
  sameAddress?: boolean;
  feeUsd?: number;
  technicianNotes?: string;
  technicianAccepted: boolean;
  technicianAcceptedAt?: string;
  technicianAcceptedById?: string;
  technicianAcceptedByName?: string;
  clientAccepted: boolean;
  clientAcceptedAt?: string;
  /** Sub-etapa 2B: el técnico ya recogió físicamente el dispositivo y va de regreso al taller */
  devicePickedUp?: boolean;
  devicePickedUpAt?: string;
  devicePickedUpById?: string;
  devicePickedUpByName?: string;
  status: LocalPickupAgreementStatus;
}

export interface WorkshopAddress {
  facilityName: string;
  streetAddress: string;
  city: string;
  state: string;
  zipCode: string;
  phone?: string;
  hours?: string;
  updatedAt?: string;
}

export interface FulfillmentMethodsConfig {
  UPS_SHIPPING: boolean;
  LOCAL_PICKUP: boolean;
  OMAHA_DROPOFF: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export type WarrantyStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'EXPIRED' | 'VOID';

export interface WarrantyInfo {
  warrantyCode: string;
  durationDays: number;
  startsAt?: string;
  expiresAt?: string;
  terms?: string;
  voided?: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export interface PaymentReceiptInfo {
  receiptNumber: string;
  /** Costo del arreglo / reparación (USD) */
  repairCostUsd?: number;
  /** Costo de viaje / recogida y entrega local (USD) */
  travelFeeUsd?: number;
  /** Subtotal antes de impuestos (repairCostUsd + travelFeeUsd) */
  subtotalUsd?: number;
  /** Tasa de impuesto aplicada (0.07 = 7%) */
  taxRate?: number;
  /** Monto de impuestos calculado (USD) */
  taxAmountUsd?: number;
  /** Total final (subtotal + impuestos) */
  amountUsd: number;
  status: 'PENDING' | 'PAID';
  paymentMethod?: string;
  /** Firma digital del cliente (PNG data URL) */
  clientSignatureDataUrl?: string;
  /** Nombre del cliente que firmó */
  clientSignedName?: string;
  /** Fecha/hora ISO de la firma del cliente */
  clientSignedAt?: string;
  /** Técnico / administrador que recibió el pago */
  collectedById?: string;
  collectedByName?: string;
  /** Marca de tiempo de guardado de la copia digital en base de datos */
  digitalCopyStoredAt?: string;
  /** Notas de entrega / pago */
  deliveryNotes?: string;
  issuedAt: string;
  paidAt?: string;
}

export interface DigitalReceiptRecord {
  receiptNumber: string;
  orderNumber: string;
  barcodeId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  fulfillmentMethod: FulfillmentMethod;
  deviceBrand: string;
  deviceModel: string;
  deviceSerialNumber?: string;
  suspectedFault: string;
  repairCostUsd: number;
  travelFeeUsd: number;
  subtotalUsd: number;
  taxRate: number;
  taxAmountUsd: number;
  totalUsd: number;
  paymentMethod: string;
  warrantyCode?: string;
  warrantyDays?: number;
  clientSignatureDataUrl?: string;
  clientSignedName?: string;
  clientSignedAt?: string;
  collectedById?: string;
  collectedByName?: string;
  deliveryNotes?: string;
  workshopName: string;
  workshopAddressLine: string;
  issuedAt: string;
  paidAt: string;
  storedAt: string;
}

export type MaintenanceAlertState =
  | 'DISABLED'
  | 'SCHEDULED'
  | 'DUE'
  | 'NOTIFIED'
  | 'APPOINTMENT_BOOKED'
  | 'COMPLETED';

export interface MaintenanceAlertInfo {
  enabled: boolean;
  intervalDays: number;
  originalIntervalDays?: number;
  scheduledFor: string;
  notes?: string;
  recurringEnabled?: boolean;
  recurringActivatedAt?: string;
  spawnedOrderNumber?: string;
  setById?: string;
  setByName?: string;
  setAt: string;
  updatedAt: string;
  emailSentAt?: string;
  emailSentCount?: number;
  lastEmailFrom?: string;
  lastEmailMode?: 'SMTP' | 'PORTAL_QUEUED';
  lastEmailError?: string;
  completedAt?: string;
  completedByName?: string;
  appointmentId?: string;
}

export type MaintenanceAppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface MaintenanceAppointment {
  id: string;
  orderNumber: string;
  generatedOrderNumber?: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  deviceSummary: string;
  preferredDate: string;
  preferredTimeSlot: string;
  fulfillmentMethod: FulfillmentMethod;
  notes?: string;
  status: MaintenanceAppointmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingEmailConfig {
  marketingEmail: string;
  senderName: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPasswordEncrypted?: string;
  hasSmtpPassword?: boolean;
  updatedAt?: string;
}

export interface DeliveryConfirmationInfo {
  confirmed: boolean;
  confirmedAt?: string;
  confirmedById?: string;
  confirmedByName?: string;
  confirmedByRole?: UserRole;
  emailSentAt?: string;
  emailSentCount?: number;
  lastEmailFrom?: string;
  lastEmailMode?: 'SMTP' | 'PORTAL_QUEUED';
  lastEmailError?: string;
}

export interface RepairEvidencePhotos {
  beforePhoto?: string;
  beforeUploadedAt?: string;
  beforeUploadedByName?: string;
  afterPhoto?: string;
  afterUploadedAt?: string;
  afterUploadedByName?: string;
}

export interface RepairOrder {
  orderNumber: string;
  barcodeId: string;
  orderKind?: 'REPAIR' | 'RECURRING_MAINTENANCE';
  quoteOrigin?: 'HOMEPAGE_SHORTCUT' | 'PORTAL';
  parentOrderNumber?: string;
  maintenanceAppointmentId?: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  fulfillmentMethod: FulfillmentMethod;
  currentStage: OrderStage;
  evaluationStatus?: OrderEvaluationStatus;
  evaluationApprovedAt?: string;
  evaluationApprovedById?: string;
  evaluationApprovedByName?: string;
  claimStatus?: 'AVAILABLE' | 'CLAIMED';
  assignedTechnicianId?: string;
  assignedTechnicianName?: string;
  /** Último técnico asignado (se conserva visible al cliente hasta asignar uno nuevo) */
  lastAssignedTechnicianName?: string;
  assignedAt?: string;
  shippingAddress?: ShippingAddress;
  localPickup?: LocalPickupDetails;
  device: DeviceInfo;
  diagnostic: DiagnosticResult;
  quote: RepairQuote;
  shippingLabel?: UpsShippingLabelData;
  /** Confirmación de paquete enviado con número de rastreo UPS proporcionado por el cliente */
  upsDispatch?: UpsDispatchInfo;
  warranty?: WarrantyInfo;
  paymentReceipt?: PaymentReceiptInfo;
  maintenanceAlert?: MaintenanceAlertInfo;
  deliveryConfirmation?: DeliveryConfirmationInfo;
  repairPhotos?: RepairEvidencePhotos;
  /** Resumen técnico final de la reparación (añadido opcionalmente por el técnico) */
  finalRepairSummary?: string;
  finalRepairSummaryUpdatedAt?: string;
  finalRepairSummaryUpdatedByName?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedById?: string;
  archivedByName?: string;
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderPayload {
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  fulfillmentMethod: FulfillmentMethod;
  shippingAddress?: ShippingAddress;
  device: DeviceInfo;
  diagnostic: DiagnosticResult;
  pendingEvaluation?: boolean;
  quoteOrigin?: 'HOMEPAGE_SHORTCUT' | 'PORTAL';
}

import { isFirebaseAdminConfigured } from '@/lib/firebase-admin';
import type {
  AuthProviderType,
  CreateOrderPayload,
  DeviceCategory,
  FulfillmentMethod,
  FulfillmentMethodsConfig,
  LocalPickupAddress,
  MaintenanceAppointment,
  MaintenanceAppointmentStatus,
  MarketingEmailConfig,
  OrderStage,
  RepairOrder,
  RepairProcedureStep,
  ScanMethod,
  ShippingAddress,
  UserProfile,
  UserRole,
  WebPushSubscriptionRecord,
  WebPushVapidConfig,
  WorkshopAddress,
} from '@/types/snapfix';

export interface SavePushSubscriptionInput {
  userId: string;
  role: UserRole;
  userName?: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface StoredUser extends UserProfile {
  passwordHash?: string;
  pinHash?: string;
  pinEncrypted?: string;
}

export interface CreateUserInput {
  id?: string;
  firebaseUid?: string;
  email: string;
  name: string;
  phone?: string;
  phoneVerified?: boolean;
  role: UserRole;
  passwordHash?: string;
  pinHash?: string;
  pinEncrypted?: string;
  specialty?: string;
  isActive?: boolean;
  emailVerified?: boolean;
  masterConfigured?: boolean;
  authProvider: AuthProviderType;
  avatarUrl?: string;
}

export interface UpdateUserPatch {
  firebaseUid?: string;
  name?: string;
  email?: string;
  phone?: string;
  phoneVerified?: boolean;
  specialty?: string;
  pinHash?: string;
  pinEncrypted?: string;
  pinLastUpdatedAt?: string;
  isActive?: boolean;
  emailVerified?: boolean;
  masterConfigured?: boolean;
  passwordHash?: string;
  authProvider?: AuthProviderType;
  avatarUrl?: string;
}

export interface UpdateStageInput {
  orderKey: string;
  nextStage: OrderStage;
  note?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
  scannedVia: ScanMethod;
  finalPriceUsd?: number;
  technicianNotes?: string;
}

export interface AddOrderHistoryCommentInput {
  orderKey: string;
  comment: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateOrderWarrantyInput {
  orderKey: string;
  durationDays: number;
  terms?: string;
  activateNow?: boolean;
  voided?: boolean;
  paymentStatus?: 'PENDING' | 'PAID';
  paymentMethod?: string;
  amountUsd?: number;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateOrderDetailsInput {
  orderKey: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  fulfillmentMethod?: FulfillmentMethod;
  deviceCategory?: DeviceCategory;
  deviceBrand?: string;
  deviceModel?: string;
  serialNumber?: string;
  issueDescription?: string;
  suspectedFault?: string;
  minPriceUsd?: number;
  maxPriceUsd?: number;
  finalPriceUsd?: number | null;
  estimatedDays?: string;
  technicianNotes?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateOrderMaintenanceInput {
  orderKey: string;
  enabled: boolean;
  intervalDays: number;
  scheduledFor: string;
  notes?: string;
  markCompleted?: boolean;
  resetNotification?: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface SetOrderRecurringMaintenanceInput {
  orderKey: string;
  recurringEnabled: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface SpawnRecurringMaintenanceOrderInput {
  sourceOrderKey: string;
  preferredDate?: string;
  preferredTimeSlot?: string;
  fulfillmentMethod?: FulfillmentMethod;
  clientNotes?: string;
  appointmentId?: string;
  recurringEnabled?: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface RecordMaintenanceEmailInput {
  orderKey: string;
  fromEmail: string;
  mode: 'SMTP' | 'PORTAL_QUEUED';
  error?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateMarketingEmailInput {
  marketingEmail: string;
  senderName?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPassword?: string;
  clearSmtpPassword?: boolean;
}

export interface SubmitTechnicalEvaluationInput {
  orderKey: string;
  suspectedFault: string;
  technicalSummary: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  microsolderingLikely: boolean;
  estimatedDays: string;
  requiredParts: string[];
  repairPlan: RepairProcedureStep[];
  finalPriceUsd: number;
  technicianNotes?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface ConfirmOrderFulfillmentInput {
  orderKey: string;
  fulfillmentMethod: FulfillmentMethod;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress?: ShippingAddress;
  localPickup?: {
    pickupAddress: LocalPickupAddress;
    deliveryAddress: LocalPickupAddress;
    sameAddress?: boolean;
  };
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface LocalPickupTechnicianQuoteInput {
  orderKey: string;
  feeUsd: number;
  technicianNotes?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface LocalPickupClientDecisionInput {
  orderKey: string;
  decision: 'ACCEPT' | 'DECLINE';
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface LocalPickupDeviceCollectedInput {
  orderKey: string;
  collected?: boolean;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface SubmitUpsTrackingInput {
  orderKey: string;
  trackingNumber: string | null;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateRepairPhotosInput {
  orderKey: string;
  beforePhoto?: string | null;
  afterPhoto?: string | null;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface UpdateFinalRepairSummaryInput {
  orderKey: string;
  summary: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface ConfirmOrderDeliveryInput {
  orderKey: string;
  repairCostUsd?: number;
  travelFeeUsd?: number;
  taxRate?: number;
  paymentMethod?: string;
  clientSignatureDataUrl?: string;
  clientSignedName?: string;
  warrantyDays?: number;
  deliveryNotes?: string;
  actorId?: string;
  actorName: string;
  actorRole: UserRole;
}

export interface CreateMaintenanceAppointmentInput {
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  deviceSummary: string;
  preferredDate: string;
  preferredTimeSlot: string;
  fulfillmentMethod: FulfillmentMethod;
  notes?: string;
}

export interface SnapFixRepository {
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUsersByEmail(email: string): Promise<StoredUser[]>;
  findUserByEmailAndRole(email: string, role: UserRole): Promise<StoredUser | null>;
  findUserByFirebaseUidAndRole(
    firebaseUid: string,
    role: UserRole
  ): Promise<StoredUser | null>;
  findUserByPhoneAndRole(
    phone: string,
    role: UserRole,
    excludeUserId?: string
  ): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  listUsersByRoles(roles: UserRole[]): Promise<StoredUser[]>;
  createUser(input: CreateUserInput): Promise<StoredUser>;
  updateUser(id: string, patch: UpdateUserPatch): Promise<StoredUser | null>;
  deleteUser(id: string): Promise<boolean>;

  getWorkshopTechPinHash(): Promise<string>;
  getWorkshopTechPinEncrypted(): Promise<string | null>;
  setWorkshopTechPinHash(pinHash: string, pinEncrypted?: string): Promise<void>;

  getWorkshopAddress(): Promise<WorkshopAddress>;
  setWorkshopAddress(address: WorkshopAddress): Promise<WorkshopAddress>;

  getFulfillmentMethodsConfig(): Promise<FulfillmentMethodsConfig>;
  setFulfillmentMethodsConfig(
    config: FulfillmentMethodsConfig
  ): Promise<FulfillmentMethodsConfig>;

  getMarketingEmailConfig(): Promise<MarketingEmailConfig>;
  setMarketingEmailConfig(input: UpdateMarketingEmailInput): Promise<MarketingEmailConfig>;

  getWebPushVapidConfig(): Promise<WebPushVapidConfig | null>;
  saveWebPushVapidConfig(config: WebPushVapidConfig): Promise<WebPushVapidConfig>;
  savePushSubscription(input: SavePushSubscriptionInput): Promise<WebPushSubscriptionRecord>;
  deletePushSubscription(endpoint: string, userId?: string): Promise<boolean>;
  listPushSubscriptions(filter?: {
    roles?: UserRole[];
    userId?: string;
  }): Promise<WebPushSubscriptionRecord[]>;

  listOrders(filter?: {
    userId?: string;
    customerEmail?: string;
    assignedTechnicianId?: string;
    visibleToTechnicianId?: string;
    stage?: OrderStage;
    search?: string;
    archivedMode?: 'EXCLUDE_ARCHIVED' | 'ONLY_ARCHIVED' | 'INCLUDE_ALL';
  }): Promise<RepairOrder[]>;

  findOrderByKey(orderKey: string): Promise<RepairOrder | null>;

  createOrder(input: {
    userId: string;
    payload: CreateOrderPayload;
  }): Promise<RepairOrder>;

  updateOrderStage(input: UpdateStageInput): Promise<RepairOrder | null>;

  addOrderHistoryComment(
    input: AddOrderHistoryCommentInput
  ): Promise<RepairOrder | null>;

  updateOrderDetails(input: UpdateOrderDetailsInput): Promise<RepairOrder | null>;

  submitTechnicalEvaluation(
    input: SubmitTechnicalEvaluationInput
  ): Promise<RepairOrder | null>;

  confirmOrderFulfillment(
    input: ConfirmOrderFulfillmentInput
  ): Promise<RepairOrder | null>;

  setLocalPickupTechnicianQuote(
    input: LocalPickupTechnicianQuoteInput
  ): Promise<RepairOrder | null>;

  respondToLocalPickupQuote(
    input: LocalPickupClientDecisionInput
  ): Promise<RepairOrder | null>;

  markLocalPickupDeviceCollected(
    input: LocalPickupDeviceCollectedInput
  ): Promise<RepairOrder | null>;

  submitUpsTrackingNumber(
    input: SubmitUpsTrackingInput
  ): Promise<RepairOrder | null>;

  updateOrderRepairPhotos(
    input: UpdateRepairPhotosInput
  ): Promise<RepairOrder | null>;

  updateOrderFinalRepairSummary(
    input: UpdateFinalRepairSummaryInput
  ): Promise<RepairOrder | null>;

  setOrderArchived(input: {
    orderKey: string;
    archived: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<RepairOrder | null>;

  deleteOrderPermanently(orderKey: string): Promise<boolean>;

  updateOrderWarranty(input: UpdateOrderWarrantyInput): Promise<RepairOrder | null>;

  updateOrderMaintenance(input: UpdateOrderMaintenanceInput): Promise<RepairOrder | null>;

  setOrderRecurringMaintenance(
    input: SetOrderRecurringMaintenanceInput
  ): Promise<RepairOrder | null>;

  spawnRecurringMaintenanceOrder(
    input: SpawnRecurringMaintenanceOrderInput
  ): Promise<RepairOrder | null>;

  recordMaintenanceEmailDispatch(
    input: RecordMaintenanceEmailInput
  ): Promise<RepairOrder | null>;

  confirmOrderDelivery(input: ConfirmOrderDeliveryInput): Promise<RepairOrder | null>;

  listMaintenanceAppointments(filter?: {
    userId?: string;
    orderNumber?: string;
  }): Promise<MaintenanceAppointment[]>;

  createMaintenanceAppointment(
    input: CreateMaintenanceAppointmentInput
  ): Promise<MaintenanceAppointment>;

  updateMaintenanceAppointmentStatus(input: {
    id: string;
    status: MaintenanceAppointmentStatus;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<MaintenanceAppointment | null>;

  deleteMaintenanceAppointment(id: string): Promise<boolean>;

  assignOrderToTechnician(input: {
    orderKey: string;
    technicianId: string | null;
    technicianName?: string;
    action?: 'ASSIGN' | 'CLAIM' | 'UNASSIGN';
    onlyIfAvailable?: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<{ order: RepairOrder | null; alreadyClaimed?: boolean }>;

  approveOrRejectQuote(input: {
    orderKey: string;
    decision: 'APPROVED' | 'REJECTED';
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
    claimOwner?: {
      userId: string;
      customerName: string;
      customerEmail: string;
      customerPhone?: string;
    };
  }): Promise<RepairOrder | null>;
}

export interface ActiveDbStatus {
  configuredProvider: string;
  activeProvider: 'local' | 'firestore';
  firebaseProjectId: string;
  fallbackReason?: string;
}

interface GlobalDbState {
  cachedRepo: SnapFixRepository | null;
  lastFirestoreProbeAt: number;
  lastFirestoreProbeResult: { ok: boolean; reason?: string } | null;
  lastStatus: ActiveDbStatus;
}

const dbGlobal = globalThis as unknown as { __snapfixDbState?: GlobalDbState };

function getDbState(): GlobalDbState {
  if (!dbGlobal.__snapfixDbState) {
    dbGlobal.__snapfixDbState = {
      cachedRepo: null,
      lastFirestoreProbeAt: 0,
      lastFirestoreProbeResult: null,
      lastStatus: {
        configuredProvider: 'firestore',
        activeProvider: 'firestore',
        firebaseProjectId:
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
          process.env.FIREBASE_PROJECT_ID ||
          'workshop-3360c',
      },
    };
  }
  return dbGlobal.__snapfixDbState;
}

export function getActiveDbStatus(): ActiveDbStatus {
  return getDbState().lastStatus;
}

async function probeFirestoreRest(projectId: string, apiKey: string): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/(default)/documents/orders?pageSize=1&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return { ok: false, reason: body?.error?.message || `HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Timeout conectando a Firestore',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getRepository(): Promise<SnapFixRepository> {
  const state = getDbState();
  if (state.cachedRepo) return state.cachedRepo;

  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    'workshop-3360c';
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '';
  const hasAdmin = isFirebaseAdminConfigured();

  if (!hasAdmin && projectId && apiKey) {
    const now = Date.now();
    const probe =
      state.lastFirestoreProbeResult && now - state.lastFirestoreProbeAt < 30_000
        ? state.lastFirestoreProbeResult
        : await probeFirestoreRest(projectId, apiKey);

    state.lastFirestoreProbeAt = now;
    state.lastFirestoreProbeResult = probe;

    if (!probe.ok) {
      const [{ LocalJsonRepository }, { CachedRepository }] = await Promise.all([
        import('./local-store'),
        import('./cached-repository'),
      ]);
      state.lastStatus = {
        configuredProvider: 'firestore',
        activeProvider: 'local',
        firebaseProjectId: projectId,
        fallbackReason: probe.reason,
      };
      return new CachedRepository(new LocalJsonRepository());
    }
  }

  const [{ FirestoreRepository }, { CachedRepository }] = await Promise.all([
    import('./firestore-store'),
    import('./cached-repository'),
  ]);
  state.cachedRepo = new CachedRepository(new FirestoreRepository());
  state.lastStatus = {
    configuredProvider: 'firestore',
    activeProvider: 'firestore',
    firebaseProjectId: projectId,
  };
  return state.cachedRepo;
}

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  generateOrderNumber,
  generateReceiptNumber,
  generateWarrantyCode,
  isWarrantyKey,
  normalizeOrderKey,
} from '@/lib/order-key';
import {
  DEFAULT_WARRANTY_DAYS,
  DEFAULT_WARRANTY_TERMS,
  SALES_TAX_RATE,
  addDaysIso,
  calculateOrderPaymentBreakdown,
  formatUsd,
  resolveOrderReceipt,
  resolveOrderWarranty,
} from '@/lib/warranty';
import { STAGE_INDEX_MAP, getStageDefinition } from '@/lib/stages';
import {
  DEFAULT_FULFILLMENT_METHODS_CONFIG,
  DEFAULT_WORKSHOP_ADDRESS,
  createUpsPrepaidLabel,
  formatWorkshopCityStateZip,
} from '@/lib/ups';
import { encryptPin, encryptSecret } from '@/lib/pin-cipher';
import {
  DEFAULT_MARKETING_EMAIL_CONFIG,
  addDaysToDateInput,
  extractDateOnly,
} from '@/lib/maintenance';
import { buildRecurringMaintenanceOrder } from '@/lib/recurring-maintenance';
import { normalizePhone } from '@/lib/phone';
import {
  buildSeedData,
  DEFAULT_DEMO_TECH_PIN,
  DEFAULT_MASTER_ADMIN_PIN,
} from './seed-data';
import type {
  CreateOrderPayload,
  DigitalReceiptRecord,
  FulfillmentMethodsConfig,
  MaintenanceAppointment,
  MaintenanceAppointmentStatus,
  MarketingEmailConfig,
  OrderStage,
  RepairOrder,
  UserRole,
  WebPushSubscriptionRecord,
  WebPushVapidConfig,
  WorkshopAddress,
} from '@/types/snapfix';
import type {
  AddOrderHistoryCommentInput,
  ConfirmOrderDeliveryInput,
  ConfirmOrderFulfillmentInput,
  CreateMaintenanceAppointmentInput,
  CreateUserInput,
  LocalPickupClientDecisionInput,
  LocalPickupDeviceCollectedInput,
  LocalPickupTechnicianQuoteInput,
  SavePushSubscriptionInput,
  UpdateFinalRepairSummaryInput,
  UpdateRepairPhotosInput,
  RecordMaintenanceEmailInput,
  SetOrderRecurringMaintenanceInput,
  SnapFixRepository,
  SpawnRecurringMaintenanceOrderInput,
  StoredUser,
  SubmitTechnicalEvaluationInput,
  SubmitUpsTrackingInput,
  UpdateMarketingEmailInput,
  UpdateOrderDetailsInput,
  UpdateOrderMaintenanceInput,
  UpdateOrderWarrantyInput,
  UpdateStageInput,
  UpdateUserPatch,
} from './index';

interface LocalDatabase {
  users: StoredUser[];
  orders: RepairOrder[];
  digitalReceipts?: DigitalReceiptRecord[];
  maintenanceAppointments?: MaintenanceAppointment[];
  workshopTechPinHash?: string;
  workshopTechPinEncrypted?: string;
  workshopAddress?: WorkshopAddress;
  fulfillmentMethodsConfig?: FulfillmentMethodsConfig;
  marketingEmailConfig?: MarketingEmailConfig;
  webPushVapidConfig?: WebPushVapidConfig;
  pushSubscriptions?: WebPushSubscriptionRecord[];
}

const DATA_DIR = path.join(process.cwd(), '.snapfix-data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function ensureMasterAndPins(db: LocalDatabase): boolean {
  let dirty = false;
  const seed = buildSeedData();

  // Asegura que siempre exista el Admin Máster con PIN inicial 190218
  const hasMaster = db.users.some((u) => u.role === 'MASTER_ADMIN');
  if (!hasMaster) {
    const masterSeed = seed.users.find((u) => u.role === 'MASTER_ADMIN');
    if (masterSeed) {
      db.users.unshift(masterSeed);
      dirty = true;
    }
  } else {
    for (const u of db.users) {
      if (u.role === 'MASTER_ADMIN' && !u.pinHash) {
        u.pinHash = bcrypt.hashSync(DEFAULT_MASTER_ADMIN_PIN, 10);
        u.isActive = true;
        dirty = true;
      }
    }
  }

  // Asegura que los técnicos registrados mantengan su PIN y estado activo
  for (const u of db.users) {
    if (u.isActive === undefined) {
      u.isActive = true;
      dirty = true;
    }
    if (u.role === 'TECHNICIAN' && !u.pinHash) {
      u.pinHash = bcrypt.hashSync(DEFAULT_DEMO_TECH_PIN, 10);
      dirty = true;
    }
  }

  return dirty;
}

function readDb(): LocalDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const seed = buildSeedData();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as LocalDatabase;
    if (ensureMasterAndPins(parsed)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    return parsed;
  } catch {
    const seed = buildSeedData();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
}

function writeDb(db: LocalDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

export class LocalJsonRepository implements SnapFixRepository {
  async findUsersByEmail(email: string): Promise<StoredUser[]> {
    const db = readDb();
    const target = email.trim().toLowerCase();
    if (!target) return [];
    return db.users.filter((u) => u.email.toLowerCase() === target);
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const matches = await this.findUsersByEmail(email);
    return matches[0] ?? null;
  }

  async findUserByEmailAndRole(
    email: string,
    role: UserRole
  ): Promise<StoredUser | null> {
    const matches = await this.findUsersByEmail(email);
    return matches.find((u) => u.role === role) ?? null;
  }

  async findUserByFirebaseUidAndRole(
    firebaseUid: string,
    role: UserRole
  ): Promise<StoredUser | null> {
    const target = firebaseUid.trim();
    if (!target) return null;
    const db = readDb();
    return (
      db.users.find((u) => u.role === role && u.firebaseUid?.trim() === target) ?? null
    );
  }

  async findUserByPhoneAndRole(
    phone: string,
    role: UserRole,
    excludeUserId?: string
  ): Promise<StoredUser | null> {
    const target = normalizePhone(phone);
    if (!target) return null;
    const db = readDb();
    return (
      db.users.find(
        (u) =>
          u.role === role &&
          (!excludeUserId || u.id !== excludeUserId) &&
          normalizePhone(u.phone) === target
      ) ?? null
    );
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const db = readDb();
    return db.users.find((u) => u.id === id) ?? null;
  }

  async listUsersByRoles(roles: UserRole[]): Promise<StoredUser[]> {
    const db = readDb();
    return db.users
      .filter((u) => roles.includes(u.role))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createUser(input: CreateUserInput): Promise<StoredUser> {
    const db = readDb();
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: input.id?.trim() || `usr_${crypto.randomBytes(6).toString('hex')}`,
      firebaseUid: input.firebaseUid?.trim() || undefined,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      phone: input.phone?.trim(),
      phoneVerified:
        input.phoneVerified ?? (input.authProvider === 'phone' || input.role !== 'CLIENT'),
      role: input.role,
      passwordHash: input.passwordHash,
      pinHash: input.pinHash,
      pinEncrypted: input.pinEncrypted,
      specialty: input.specialty?.trim(),
      isActive: input.isActive ?? true,
      emailVerified: input.emailVerified ?? (input.authProvider !== 'email'),
      masterConfigured: input.masterConfigured,
      pinLastUpdatedAt: input.pinHash ? now : undefined,
      authProvider: input.authProvider,
      avatarUrl: input.avatarUrl,
      createdAt: now,
    };
    db.users.push(user);
    writeDb(db);
    return user;
  }

  async updateUser(id: string, patch: UpdateUserPatch): Promise<StoredUser | null> {
    const db = readDb();
    const index = db.users.findIndex((u) => u.id === id);
    if (index === -1) return null;

    const current = db.users[index];
    const updated: StoredUser = {
      ...current,
      ...(patch.firebaseUid !== undefined ? { firebaseUid: patch.firebaseUid.trim() } : {}),
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.email !== undefined ? { email: patch.email.trim().toLowerCase() } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
      ...(patch.phoneVerified !== undefined ? { phoneVerified: patch.phoneVerified } : {}),
      ...(patch.specialty !== undefined ? { specialty: patch.specialty.trim() } : {}),
      ...(patch.pinHash !== undefined ? { pinHash: patch.pinHash } : {}),
      ...(patch.pinEncrypted !== undefined ? { pinEncrypted: patch.pinEncrypted } : {}),
      ...(patch.pinLastUpdatedAt !== undefined
        ? { pinLastUpdatedAt: patch.pinLastUpdatedAt }
        : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.emailVerified !== undefined ? { emailVerified: patch.emailVerified } : {}),
      ...(patch.masterConfigured !== undefined
        ? { masterConfigured: patch.masterConfigured }
        : {}),
      ...(patch.passwordHash !== undefined ? { passwordHash: patch.passwordHash } : {}),
      ...(patch.authProvider !== undefined ? { authProvider: patch.authProvider } : {}),
      ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
    };

    db.users[index] = updated;
    writeDb(db);
    return updated;
  }

  async deleteUser(id: string): Promise<boolean> {
    const db = readDb();
    const before = db.users.length;
    db.users = db.users.filter((u) => u.id !== id);
    if (db.users.length === before) return false;
    writeDb(db);
    return true;
  }

  async getWorkshopTechPinHash(): Promise<string> {
    const db = readDb();
    if (db.workshopTechPinHash) return db.workshopTechPinHash;
    const defaultHash = bcrypt.hashSync(DEFAULT_DEMO_TECH_PIN, 10);
    db.workshopTechPinHash = defaultHash;
    db.workshopTechPinEncrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
    writeDb(db);
    return defaultHash;
  }

  async getWorkshopTechPinEncrypted(): Promise<string | null> {
    const db = readDb();
    if (db.workshopTechPinEncrypted) return db.workshopTechPinEncrypted;
    if (!db.workshopTechPinHash) {
      const defaultHash = bcrypt.hashSync(DEFAULT_DEMO_TECH_PIN, 10);
      const encrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
      db.workshopTechPinHash = defaultHash;
      db.workshopTechPinEncrypted = encrypted;
      writeDb(db);
      return encrypted;
    }
    if (await bcrypt.compare(DEFAULT_DEMO_TECH_PIN, db.workshopTechPinHash)) {
      const encrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
      db.workshopTechPinEncrypted = encrypted;
      writeDb(db);
      return encrypted;
    }
    return null;
  }

  async setWorkshopTechPinHash(pinHash: string, pinEncrypted?: string): Promise<void> {
    const db = readDb();
    db.workshopTechPinHash = pinHash;
    db.workshopTechPinEncrypted = pinEncrypted;
    writeDb(db);
  }

  async getWorkshopAddress(): Promise<WorkshopAddress> {
    const db = readDb();
    return db.workshopAddress ? { ...db.workshopAddress } : { ...DEFAULT_WORKSHOP_ADDRESS };
  }

  async setWorkshopAddress(address: WorkshopAddress): Promise<WorkshopAddress> {
    const db = readDb();
    const saved: WorkshopAddress = {
      facilityName: address.facilityName.trim(),
      streetAddress: address.streetAddress.trim(),
      city: address.city.trim(),
      state: address.state.trim().toUpperCase(),
      zipCode: address.zipCode.trim(),
      phone: address.phone?.trim() || undefined,
      hours: address.hours?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    db.workshopAddress = saved;
    writeDb(db);
    return saved;
  }

  async getMarketingEmailConfig(): Promise<MarketingEmailConfig> {
    const db = readDb();
    const cfg = db.marketingEmailConfig;
    if (cfg) {
      return {
        ...DEFAULT_MARKETING_EMAIL_CONFIG,
        ...cfg,
        hasSmtpPassword: Boolean(cfg.smtpPasswordEncrypted),
      };
    }
    return { ...DEFAULT_MARKETING_EMAIL_CONFIG };
  }

  async setMarketingEmailConfig(
    input: UpdateMarketingEmailInput
  ): Promise<MarketingEmailConfig> {
    const db = readDb();
    const existing = db.marketingEmailConfig ?? DEFAULT_MARKETING_EMAIL_CONFIG;
    let smtpPasswordEncrypted = existing.smtpPasswordEncrypted;
    if (input.clearSmtpPassword) {
      smtpPasswordEncrypted = undefined;
    } else if (input.smtpPassword?.trim()) {
      smtpPasswordEncrypted = encryptSecret(input.smtpPassword.trim());
    }

    const saved: MarketingEmailConfig = {
      marketingEmail: input.marketingEmail.trim().toLowerCase(),
      senderName:
        input.senderName?.trim() ||
        existing.senderName ||
        DEFAULT_MARKETING_EMAIL_CONFIG.senderName,
      smtpHost: input.smtpHost?.trim() || undefined,
      smtpPort:
        typeof input.smtpPort === 'number' && input.smtpPort > 0
          ? Math.round(input.smtpPort)
          : undefined,
      smtpSecure: Boolean(input.smtpSecure),
      smtpUser: input.smtpUser?.trim() || undefined,
      smtpPasswordEncrypted,
      hasSmtpPassword: Boolean(smtpPasswordEncrypted),
      updatedAt: new Date().toISOString(),
    };
    db.marketingEmailConfig = saved;
    writeDb(db);
    return saved;
  }

  async getFulfillmentMethodsConfig(): Promise<FulfillmentMethodsConfig> {
    const db = readDb();
    const current = db.fulfillmentMethodsConfig;
    if (!current) return { ...DEFAULT_FULFILLMENT_METHODS_CONFIG };
    return {
      UPS_SHIPPING: current.UPS_SHIPPING !== false,
      LOCAL_PICKUP: current.LOCAL_PICKUP !== false,
      OMAHA_DROPOFF: current.OMAHA_DROPOFF !== false,
      updatedAt: current.updatedAt,
      updatedBy: current.updatedBy,
    };
  }

  async setFulfillmentMethodsConfig(
    config: FulfillmentMethodsConfig
  ): Promise<FulfillmentMethodsConfig> {
    const db = readDb();
    const saved: FulfillmentMethodsConfig = {
      UPS_SHIPPING: Boolean(config.UPS_SHIPPING),
      LOCAL_PICKUP: Boolean(config.LOCAL_PICKUP),
      OMAHA_DROPOFF: Boolean(config.OMAHA_DROPOFF),
      updatedBy: config.updatedBy?.trim() || undefined,
      updatedAt: config.updatedAt || new Date().toISOString(),
    };
    db.fulfillmentMethodsConfig = saved;
    writeDb(db);
    return saved;
  }

  async listOrders(filter?: {
    userId?: string;
    customerEmail?: string;
    assignedTechnicianId?: string;
    visibleToTechnicianId?: string;
    stage?: OrderStage;
    search?: string;
    archivedMode?: 'EXCLUDE_ARCHIVED' | 'ONLY_ARCHIVED' | 'INCLUDE_ALL';
  }): Promise<RepairOrder[]> {
    const db = readDb();
    let results = [...db.orders];
    const normalizedEmail = filter?.customerEmail?.trim().toLowerCase() || undefined;

    if (filter?.userId && normalizedEmail) {
      results = results.filter(
        (o) =>
          o.userId === filter.userId ||
          o.customerEmail.trim().toLowerCase() === normalizedEmail
      );
    } else if (filter?.userId) {
      results = results.filter((o) => o.userId === filter.userId);
    } else if (normalizedEmail) {
      results = results.filter(
        (o) => o.customerEmail.trim().toLowerCase() === normalizedEmail
      );
    }

    if (filter?.assignedTechnicianId) {
      results = results.filter(
        (o) => o.assignedTechnicianId === filter.assignedTechnicianId
      );
    }

    if (filter?.visibleToTechnicianId) {
      results = results.filter(
        (o) =>
          !o.assignedTechnicianId ||
          o.assignedTechnicianId === filter.visibleToTechnicianId
      );
    }

    if (filter?.archivedMode === 'EXCLUDE_ARCHIVED') {
      results = results.filter((o) => !o.archived);
    } else if (filter?.archivedMode === 'ONLY_ARCHIVED') {
      results = results.filter((o) => Boolean(o.archived));
    }

    if (filter?.stage) {
      results = results.filter((o) => o.currentStage === filter.stage);
    }

    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      results = results.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.barcodeId.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.device.brand.toLowerCase().includes(q) ||
          o.device.model.toLowerCase().includes(q) ||
          (o.shippingLabel?.upsTrackingNumber.toLowerCase().includes(q) ?? false)
      );
    }

    return results.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  async findOrderByKey(orderKey: string): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(orderKey);
    const fallbackOrderNumber = isWarrantyKey(normalized)
      ? normalized.replace(/^WAR-/, 'SFX-')
      : null;
    return (
      db.orders.find(
        (o) =>
          normalizeOrderKey(o.orderNumber) === normalized ||
          normalizeOrderKey(o.barcodeId) === normalized ||
          (o.warranty?.warrantyCode &&
            normalizeOrderKey(o.warranty.warrantyCode) === normalized) ||
          (fallbackOrderNumber &&
            normalizeOrderKey(o.orderNumber) === fallbackOrderNumber) ||
          (o.shippingLabel &&
            normalizeOrderKey(o.shippingLabel.upsTrackingNumber) === normalized)
      ) ?? null
    );
  }

  async createOrder(input: {
    userId: string;
    payload: CreateOrderPayload;
  }): Promise<RepairOrder> {
    const db = readDb();
    let orderNumber = generateOrderNumber();
    while (db.orders.some((o) => o.orderNumber === orderNumber)) {
      orderNumber = generateOrderNumber();
    }

    const barcodeId = orderNumber;
    const now = new Date().toISOString();
    const workshopAddress = db.workshopAddress ?? DEFAULT_WORKSHOP_ADDRESS;

    const isPendingEval = Boolean(input.payload.pendingEvaluation);

    const shippingLabel =
      !isPendingEval && input.payload.fulfillmentMethod === 'UPS_SHIPPING'
        ? createUpsPrepaidLabel({
            orderNumber,
            barcodeId,
            customerName: input.payload.customerName,
            category: input.payload.device.category,
            shippingAddress: input.payload.shippingAddress,
            workshopAddress,
          })
        : undefined;

    const order: RepairOrder = {
      orderNumber,
      barcodeId,
      quoteOrigin: input.payload.quoteOrigin,
      userId: input.userId,
      customerName: input.payload.customerName.trim(),
      customerEmail: input.payload.customerEmail.trim().toLowerCase(),
      customerPhone: input.payload.customerPhone?.trim(),
      fulfillmentMethod: input.payload.fulfillmentMethod,
      currentStage: 'ORDER_CREATED',
      evaluationStatus: isPendingEval ? 'PENDING_EVALUATION' : 'FULFILLMENT_CONFIRMED',
      claimStatus: 'AVAILABLE',
      shippingAddress: input.payload.shippingAddress,
      device: input.payload.device,
      diagnostic: input.payload.diagnostic,
      quote: {
        minPriceUsd: isPendingEval ? 0 : input.payload.diagnostic.minPriceUsd,
        maxPriceUsd: isPendingEval ? 0 : input.payload.diagnostic.maxPriceUsd,
        estimatedDays: input.payload.diagnostic.estimatedDays,
        status: 'ESTIMATED',
      },
      shippingLabel,
      warranty: {
        warrantyCode: generateWarrantyCode(orderNumber),
        durationDays: DEFAULT_WARRANTY_DAYS,
        terms: DEFAULT_WARRANTY_TERMS,
        voided: false,
        updatedAt: now,
      },
      paymentReceipt: {
        receiptNumber: generateReceiptNumber(orderNumber),
        amountUsd: isPendingEval
          ? 0
          : Math.round(
              (input.payload.diagnostic.minPriceUsd + input.payload.diagnostic.maxPriceUsd) / 2
            ),
        status: 'PENDING',
        paymentMethod: 'Pendiente de confirmación',
        issuedAt: now,
      },
      statusHistory: [
        {
          id: `evt_${crypto.randomBytes(6).toString('hex')}`,
          orderNumber,
          barcodeId,
          stage: 'ORDER_CREATED',
          note: isPendingEval
            ? 'Solicitud enviada para evaluación técnica directa en taller. Esperando que un técnico reclame la orden y genere el diagnóstico.'
            : input.payload.fulfillmentMethod === 'UPS_SHIPPING'
              ? `Orden creada con etiqueta prepagada UPS (${shippingLabel?.upsTrackingNumber}) hacia ${workshopAddress.facilityName}.`
              : input.payload.fulfillmentMethod === 'LOCAL_PICKUP'
                ? `Orden creada para entrega / retiro en punto de recogida local (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`
                : `Orden creada para visita y entrega directa en taller (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`,
          actorId: input.userId,
          actorName: input.payload.customerName.trim(),
          actorRole: 'CLIENT',
          scannedVia: 'SYSTEM',
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(order);
    writeDb(db);
    return order;
  }

  async updateOrderStage(input: UpdateStageInput): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized ||
        (o.shippingLabel &&
          normalizeOrderKey(o.shippingLabel.upsTrackingNumber) === normalized)
    );

    if (index === -1) return null;

    const order = db.orders[index];
    const stageDef = getStageDefinition(input.nextStage, order.fulfillmentMethod);
    const isSteppingBack =
      (STAGE_INDEX_MAP[input.nextStage] ?? 0) <
      (STAGE_INDEX_MAP[order.currentStage] ?? 0);
    const now = new Date().toISOString();

    if (input.nextStage === 'ORDER_CREATED' && order.localPickup?.devicePickedUp) {
      order.localPickup = {
        ...order.localPickup,
        devicePickedUp: false,
        devicePickedUpAt: undefined,
        devicePickedUpById: undefined,
        devicePickedUpByName: undefined,
      };
    }
    if (input.nextStage === 'ORDER_CREATED' && order.upsDispatch) {
      order.upsDispatch = undefined;
    }

    order.currentStage = input.nextStage;
    order.updatedAt = now;

    if (typeof input.finalPriceUsd === 'number' && input.finalPriceUsd > 0) {
      order.quote.finalPriceUsd = Math.round(input.finalPriceUsd);
      const currentReceipt = resolveOrderReceipt(order);
      order.paymentReceipt = {
        ...currentReceipt,
        amountUsd: order.quote.finalPriceUsd,
      };
    }

    if (input.technicianNotes?.trim()) {
      order.diagnostic.technicianNotes = input.technicianNotes.trim();
    }

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: input.nextStage,
      note:
        input.note?.trim() ||
        (isSteppingBack
          ? `Etapa regresada a: ${stageDef.label}.`
          : stageDef.defaultTechNote),
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: input.scannedVia,
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async updateOrderWarranty(input: UpdateOrderWarrantyInput): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized ||
        (o.warranty?.warrantyCode &&
          normalizeOrderKey(o.warranty.warrantyCode) === normalized)
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const existingWarranty = resolveOrderWarranty(order);
    const durationDays = Math.max(0, Math.min(1095, Math.round(input.durationDays)));
    let startsAt = existingWarranty.startsAt;
    if (input.activateNow && !startsAt) {
      startsAt = now;
    } else if (!startsAt && order.currentStage === 'READY_OR_SHIPPED' && durationDays > 0) {
      startsAt = now;
    }
    const expiresAt =
      startsAt && durationDays > 0 ? addDaysIso(startsAt, durationDays) : undefined;

    order.warranty = {
      warrantyCode: existingWarranty.warrantyCode,
      durationDays,
      startsAt,
      expiresAt,
      terms: input.terms?.trim() || existingWarranty.terms || DEFAULT_WARRANTY_TERMS,
      voided: input.voided !== undefined ? input.voided : Boolean(existingWarranty.voided),
      updatedBy: input.actorName,
      updatedAt: now,
    };

    const existingReceipt = resolveOrderReceipt(order);
    const nextRepairCost =
      typeof input.amountUsd === 'number' && input.amountUsd > 0
        ? Math.round(input.amountUsd * 100) / 100
        : existingReceipt.repairCostUsd;
    const recalculated = calculateOrderPaymentBreakdown(order, {
      repairCostUsd: nextRepairCost,
    });
    const nextPaymentStatus = input.paymentStatus ?? existingReceipt.status;

    order.paymentReceipt = {
      ...existingReceipt,
      receiptNumber: existingReceipt.receiptNumber,
      repairCostUsd: recalculated.repairCostUsd,
      travelFeeUsd: recalculated.travelFeeUsd,
      subtotalUsd: recalculated.subtotalUsd,
      taxRate: recalculated.taxRate,
      taxAmountUsd: recalculated.taxAmountUsd,
      amountUsd: recalculated.totalUsd,
      status: nextPaymentStatus,
      paymentMethod: input.paymentMethod?.trim() || existingReceipt.paymentMethod,
      issuedAt: existingReceipt.issuedAt || order.createdAt,
      paidAt:
        nextPaymentStatus === 'PAID' ? existingReceipt.paidAt || now : undefined,
    };

    if (typeof input.amountUsd === 'number' && input.amountUsd > 0) {
      order.quote.finalPriceUsd = recalculated.repairCostUsd;
    }

    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: order.warranty.voided
        ? `Garantía (${order.warranty.warrantyCode}) marcada como anulada por ${input.actorName}.`
        : `Garantía asignada: ${durationDays} días (${order.warranty.warrantyCode}) · Recibo ${order.paymentReceipt.receiptNumber}: ${nextPaymentStatus === 'PAID' ? 'PAGADO' : 'PENDIENTE'} ($${formatUsd(recalculated.totalUsd)} USD).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async updateOrderMaintenance(
    input: UpdateOrderMaintenanceInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const prev = order.maintenanceAlert;
    const normalizedDate = extractDateOnly(input.scheduledFor) || extractDateOnly(now);
    const intervalDays = Math.max(0, Math.min(1095, Math.round(input.intervalDays)));

    if (!input.enabled) {
      order.maintenanceAlert = {
        enabled: false,
        intervalDays,
        originalIntervalDays: prev?.originalIntervalDays ?? intervalDays,
        scheduledFor: normalizedDate,
        notes: input.notes?.trim() || prev?.notes,
        recurringEnabled: false,
        recurringActivatedAt: prev?.recurringActivatedAt,
        spawnedOrderNumber: prev?.spawnedOrderNumber,
        setById: input.actorId || prev?.setById,
        setByName: input.actorName || prev?.setByName,
        setAt: prev?.setAt || now,
        updatedAt: now,
        completedAt: prev?.completedAt,
        completedByName: prev?.completedByName,
      };
    } else if (input.markCompleted) {
      order.maintenanceAlert = {
        ...(prev || {
          intervalDays,
          originalIntervalDays: intervalDays,
          scheduledFor: normalizedDate,
          setById: input.actorId,
          setByName: input.actorName,
          setAt: now,
        }),
        enabled: true,
        updatedAt: now,
        completedAt: now,
        completedByName: input.actorName,
      };
    } else {
      const dateChanged = prev?.scheduledFor !== normalizedDate;
      const shouldReset = Boolean(input.resetNotification || dateChanged || prev?.completedAt);
      const originalIntervalDays = order.parentOrderNumber
        ? (prev?.originalIntervalDays ?? intervalDays)
        : intervalDays;
      order.maintenanceAlert = {
        enabled: true,
        intervalDays,
        originalIntervalDays,
        scheduledFor: normalizedDate,
        notes: input.notes?.trim() || undefined,
        recurringEnabled: prev?.recurringEnabled === false ? false : true,
        recurringActivatedAt: prev?.recurringActivatedAt || now,
        spawnedOrderNumber: shouldReset ? undefined : prev?.spawnedOrderNumber,
        setById: input.actorId,
        setByName: input.actorName,
        setAt: prev?.setAt || now,
        updatedAt: now,
        emailSentAt: shouldReset ? undefined : prev?.emailSentAt,
        emailSentCount: shouldReset ? 0 : prev?.emailSentCount,
        lastEmailFrom: shouldReset ? undefined : prev?.lastEmailFrom,
        lastEmailMode: shouldReset ? undefined : prev?.lastEmailMode,
        lastEmailError: undefined,
        completedAt: undefined,
        completedByName: undefined,
        appointmentId: shouldReset ? undefined : prev?.appointmentId,
      };
    }

    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: !input.enabled
        ? `Aviso de mantenimiento general desactivado por ${input.actorName}.`
        : input.markCompleted
          ? `Mantenimiento general marcado como completado por ${input.actorName}.`
          : `Aviso de mantenimiento general activado para el ${normalizedDate} (${intervalDays} días) por ${input.actorName}.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async setOrderRecurringMaintenance(
    input: SetOrderRecurringMaintenanceInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (!order.maintenanceAlert) return null;

    const now = new Date().toISOString();
    const prev = order.maintenanceAlert;
    const originalIntervalDays = prev.originalIntervalDays ?? prev.intervalDays;

    if (input.recurringEnabled) {
      const wasCompletedWithoutSpawn = Boolean(prev.completedAt && !prev.spawnedOrderNumber);
      const nextScheduledFor = wasCompletedWithoutSpawn
        ? originalIntervalDays > 0
          ? addDaysToDateInput(
              originalIntervalDays,
              new Date(prev.completedAt || now)
            )
          : extractDateOnly(now)
        : prev.scheduledFor;

      order.maintenanceAlert = {
        ...prev,
        enabled: true,
        originalIntervalDays,
        scheduledFor: nextScheduledFor,
        recurringEnabled: true,
        recurringActivatedAt: prev.recurringActivatedAt || now,
        completedAt: wasCompletedWithoutSpawn ? undefined : prev.completedAt,
        completedByName: wasCompletedWithoutSpawn ? undefined : prev.completedByName,
        appointmentId: wasCompletedWithoutSpawn ? undefined : prev.appointmentId,
        updatedAt: now,
      };
    } else {
      order.maintenanceAlert = {
        ...prev,
        originalIntervalDays,
        recurringEnabled: false,
        updatedAt: now,
      };
    }

    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: input.recurringEnabled
        ? `Mantenimiento recurrente activado por ${input.actorName} (cada ${originalIntervalDays} días, tiempo definido por el técnico).`
        : `Mantenimiento recurrente desactivado por ${input.actorName}.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async spawnRecurringMaintenanceOrder(
    input: SpawnRecurringMaintenanceOrderInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.sourceOrderKey);
    const sourceIdx = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (sourceIdx === -1) return null;

    const sourceOrder = db.orders[sourceIdx];
    if (sourceOrder.maintenanceAlert?.spawnedOrderNumber && !input.appointmentId) {
      const existingSpawn = db.orders.find(
        (o) => o.orderNumber === sourceOrder.maintenanceAlert?.spawnedOrderNumber
      );
      if (existingSpawn) return existingSpawn;
    }

    let orderNumber = generateOrderNumber();
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const exists = db.orders.some((o) => o.orderNumber === orderNumber);
      if (!exists) break;
      orderNumber = generateOrderNumber();
    }

    const now = new Date().toISOString();
    const workshopAddress = db.workshopAddress ?? DEFAULT_WORKSHOP_ADDRESS;
    const newOrder = buildRecurringMaintenanceOrder({
      sourceOrder,
      orderNumber,
      workshopAddress,
      now,
      fulfillmentMethod: input.fulfillmentMethod,
      preferredDate: input.preferredDate,
      preferredTimeSlot: input.preferredTimeSlot,
      clientNotes: input.clientNotes,
      appointmentId: input.appointmentId,
      recurringEnabled: input.recurringEnabled,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
    });

    if (sourceOrder.maintenanceAlert) {
      sourceOrder.maintenanceAlert = {
        ...sourceOrder.maintenanceAlert,
        originalIntervalDays:
          sourceOrder.maintenanceAlert.originalIntervalDays ??
          sourceOrder.maintenanceAlert.intervalDays,
        spawnedOrderNumber: newOrder.orderNumber,
        appointmentId: input.appointmentId || sourceOrder.maintenanceAlert.appointmentId,
        completedAt: sourceOrder.maintenanceAlert.completedAt || now,
        completedByName:
          sourceOrder.maintenanceAlert.completedByName || input.actorName,
        updatedAt: now,
      };
    }
    sourceOrder.updatedAt = now;
    sourceOrder.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: sourceOrder.orderNumber,
      barcodeId: sourceOrder.barcodeId,
      stage: sourceOrder.currentStage,
      note: `Nueva orden recurrente de mantenimiento ${newOrder.orderNumber} enviada a la cola global del taller.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'SYSTEM',
      createdAt: now,
    });

    db.orders[sourceIdx] = sourceOrder;
    db.orders.unshift(newOrder);

    if (input.appointmentId && db.maintenanceAppointments) {
      const aptIdx = db.maintenanceAppointments.findIndex(
        (a) => a.id === input.appointmentId
      );
      if (aptIdx !== -1) {
        db.maintenanceAppointments[aptIdx] = {
          ...db.maintenanceAppointments[aptIdx],
          generatedOrderNumber: newOrder.orderNumber,
          updatedAt: now,
        };
      }
    }

    writeDb(db);
    return newOrder;
  }

  async recordMaintenanceEmailDispatch(
    input: RecordMaintenanceEmailInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (!order.maintenanceAlert?.enabled) return null;

    const now = new Date().toISOString();
    order.maintenanceAlert = {
      ...order.maintenanceAlert,
      emailSentAt: input.error ? order.maintenanceAlert.emailSentAt : now,
      emailSentCount: input.error
        ? order.maintenanceAlert.emailSentCount || 0
        : (order.maintenanceAlert.emailSentCount || 0) + 1,
      lastEmailFrom: input.fromEmail,
      lastEmailMode: input.mode,
      lastEmailError: input.error || undefined,
      updatedAt: now,
    };
    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: input.error
        ? `Intento de aviso de mantenimiento por correo fallido: ${input.error}`
        : `Aviso de mantenimiento enviado al cliente (${order.customerEmail}) desde ${input.fromEmail}.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async confirmOrderDelivery(
    input: ConfirmOrderDeliveryInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const prev = order.deliveryConfirmation;
    const workshopAddress = db.workshopAddress ?? DEFAULT_WORKSHOP_ADDRESS;

    order.currentStage = 'READY_OR_SHIPPED';

    const breakdown = calculateOrderPaymentBreakdown(order, {
      repairCostUsd: input.repairCostUsd,
      travelFeeUsd: input.travelFeeUsd,
      taxRate: input.taxRate ?? SALES_TAX_RATE,
    });
    order.quote = {
      ...order.quote,
      finalPriceUsd: breakdown.repairCostUsd,
    };
    if (order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup) {
      order.localPickup = {
        ...order.localPickup,
        feeUsd: breakdown.travelFeeUsd,
      };
    }

    const currentWarranty = resolveOrderWarranty(order);
    const durationDays =
      typeof input.warrantyDays === 'number' && Number.isFinite(input.warrantyDays)
        ? Math.max(0, Math.round(input.warrantyDays))
        : currentWarranty.durationDays;
    const startsAt = currentWarranty.startsAt || now;
    const expiresAt =
      durationDays > 0 ? addDaysIso(startsAt, durationDays) : undefined;
    order.warranty = {
      ...currentWarranty,
      durationDays,
      startsAt,
      expiresAt,
      updatedBy: input.actorName,
      updatedAt: now,
    };

    const receiptNumber =
      order.paymentReceipt?.receiptNumber || generateReceiptNumber(order.orderNumber);
    const paymentMethod =
      input.paymentMethod?.trim() ||
      order.paymentReceipt?.paymentMethod ||
      'Efectivo en Entrega';
    const clientSignedName =
      input.clientSignedName?.trim() || order.customerName;

    order.paymentReceipt = {
      receiptNumber,
      repairCostUsd: breakdown.repairCostUsd,
      travelFeeUsd: breakdown.travelFeeUsd,
      subtotalUsd: breakdown.subtotalUsd,
      taxRate: breakdown.taxRate,
      taxAmountUsd: breakdown.taxAmountUsd,
      amountUsd: breakdown.totalUsd,
      status: 'PAID',
      paymentMethod,
      clientSignatureDataUrl:
        input.clientSignatureDataUrl || order.paymentReceipt?.clientSignatureDataUrl,
      clientSignedName,
      clientSignedAt: now,
      collectedById: input.actorId,
      collectedByName: input.actorName,
      digitalCopyStoredAt: now,
      deliveryNotes: input.deliveryNotes?.trim() || undefined,
      issuedAt: order.paymentReceipt?.issuedAt || now,
      paidAt: now,
    };

    const digitalReceipt: DigitalReceiptRecord = {
      receiptNumber,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      fulfillmentMethod: order.fulfillmentMethod,
      deviceBrand: order.device.brand,
      deviceModel: order.device.model,
      deviceSerialNumber: order.device.serialNumber,
      suspectedFault: order.diagnostic.suspectedFault,
      repairCostUsd: breakdown.repairCostUsd,
      travelFeeUsd: breakdown.travelFeeUsd,
      subtotalUsd: breakdown.subtotalUsd,
      taxRate: breakdown.taxRate,
      taxAmountUsd: breakdown.taxAmountUsd,
      totalUsd: breakdown.totalUsd,
      paymentMethod,
      warrantyCode: order.warranty.warrantyCode,
      warrantyDays: order.warranty.durationDays,
      clientSignatureDataUrl: order.paymentReceipt.clientSignatureDataUrl,
      clientSignedName,
      clientSignedAt: now,
      collectedById: input.actorId,
      collectedByName: input.actorName,
      deliveryNotes: input.deliveryNotes?.trim() || undefined,
      workshopName: workshopAddress.facilityName,
      workshopAddressLine: `${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}`,
      issuedAt: order.paymentReceipt.issuedAt,
      paidAt: now,
      storedAt: now,
    };

    const receipts = db.digitalReceipts || [];
    const existingReceiptIdx = receipts.findIndex(
      (r) => r.receiptNumber === receiptNumber
    );
    if (existingReceiptIdx >= 0) {
      receipts[existingReceiptIdx] = digitalReceipt;
    } else {
      receipts.unshift(digitalReceipt);
    }
    db.digitalReceipts = receipts;

    order.deliveryConfirmation = {
      ...prev,
      confirmed: true,
      confirmedAt: prev?.confirmedAt || now,
      confirmedById: prev?.confirmedById || input.actorId,
      confirmedByName: prev?.confirmedByName || input.actorName,
      confirmedByRole: prev?.confirmedByRole || input.actorRole,
    };

    order.archived = true;
    order.archivedAt = order.archivedAt || now;
    order.archivedById = order.archivedById || input.actorId;
    order.archivedByName = order.archivedByName || input.actorName;
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: 'READY_OR_SHIPPED',
      note: `Entrega y pago completados por ${input.actorName}. Recibo digital ${receiptNumber} guardado ($${formatUsd(breakdown.totalUsd)} USD).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async listMaintenanceAppointments(filter?: {
    userId?: string;
    orderNumber?: string;
  }): Promise<MaintenanceAppointment[]> {
    const db = readDb();
    let results = [...(db.maintenanceAppointments || [])];
    if (filter?.userId) results = results.filter((a) => a.userId === filter.userId);
    if (filter?.orderNumber) {
      results = results.filter((a) => a.orderNumber === filter.orderNumber);
    }
    return results.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async createMaintenanceAppointment(
    input: CreateMaintenanceAppointmentInput
  ): Promise<MaintenanceAppointment> {
    const db = readDb();
    const now = new Date().toISOString();
    const appointment: MaintenanceAppointment = {
      id: `apt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: input.orderNumber,
      userId: input.userId,
      customerName: input.customerName.trim(),
      customerEmail: input.customerEmail.trim().toLowerCase(),
      customerPhone: input.customerPhone?.trim() || undefined,
      deviceSummary: input.deviceSummary.trim(),
      preferredDate: extractDateOnly(input.preferredDate),
      preferredTimeSlot: input.preferredTimeSlot.trim(),
      fulfillmentMethod: input.fulfillmentMethod,
      notes: input.notes?.trim() || undefined,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    db.maintenanceAppointments = [appointment, ...(db.maintenanceAppointments || [])];
    const orderIdx = db.orders.findIndex((o) => o.orderNumber === input.orderNumber);
    if (orderIdx !== -1) {
      const order = db.orders[orderIdx];
      if (order.maintenanceAlert?.enabled) {
        order.maintenanceAlert = {
          ...order.maintenanceAlert,
          appointmentId: appointment.id,
          updatedAt: now,
        };
      }
      order.updatedAt = now;
      order.statusHistory.push({
        id: `evt_${crypto.randomBytes(6).toString('hex')}`,
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        stage: order.currentStage,
        note: `Cliente agendó cita de mantenimiento general para el ${appointment.preferredDate} (${appointment.preferredTimeSlot}).`,
        actorId: input.userId,
        actorName: appointment.customerName,
        actorRole: 'CLIENT',
        scannedVia: 'MANUAL',
        createdAt: now,
      });
      db.orders[orderIdx] = order;
    }
    writeDb(db);
    return appointment;
  }

  async updateMaintenanceAppointmentStatus(input: {
    id: string;
    status: MaintenanceAppointmentStatus;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<MaintenanceAppointment | null> {
    const db = readDb();
    const list = db.maintenanceAppointments || [];
    const idx = list.findIndex((a) => a.id === input.id);
    if (idx === -1) return null;

    const now = new Date().toISOString();
    const updated: MaintenanceAppointment = {
      ...list[idx],
      status: input.status,
      updatedAt: now,
    };
    list[idx] = updated;
    db.maintenanceAppointments = list;

    const orderIdx = db.orders.findIndex((o) => o.orderNumber === updated.orderNumber);
    if (orderIdx !== -1 && db.orders[orderIdx].maintenanceAlert?.enabled) {
      const alert = db.orders[orderIdx].maintenanceAlert!;
      if (input.status === 'COMPLETED') {
        db.orders[orderIdx].maintenanceAlert = {
          ...alert,
          completedAt: now,
          completedByName: input.actorName,
          updatedAt: now,
        };
      } else if (input.status === 'CANCELLED' && alert.appointmentId === updated.id) {
        db.orders[orderIdx].maintenanceAlert = {
          ...alert,
          appointmentId: undefined,
          updatedAt: now,
        };
      }
      db.orders[orderIdx].updatedAt = now;
    }

    writeDb(db);
    return updated;
  }

  async deleteMaintenanceAppointment(id: string): Promise<boolean> {
    const db = readDb();
    const list = db.maintenanceAppointments || [];
    const target = list.find((a) => a.id === id);
    if (!target) return false;

    db.maintenanceAppointments = list.filter((a) => a.id !== id);
    const orderIdx = db.orders.findIndex((o) => o.orderNumber === target.orderNumber);
    if (orderIdx !== -1 && db.orders[orderIdx].maintenanceAlert?.appointmentId === id) {
      db.orders[orderIdx].maintenanceAlert = {
        ...db.orders[orderIdx].maintenanceAlert!,
        appointmentId: undefined,
        updatedAt: new Date().toISOString(),
      };
    }
    writeDb(db);
    return true;
  }

  async updateOrderDetails(
    input: UpdateOrderDetailsInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const idx = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (idx === -1) return null;

    const order = db.orders[idx];
    const now = new Date().toISOString();
    if (input.customerName !== undefined && input.customerName.trim()) {
      order.customerName = input.customerName.trim();
    }
    if (input.customerEmail !== undefined && input.customerEmail.trim()) {
      order.customerEmail = input.customerEmail.trim().toLowerCase();
    }
    if (input.customerPhone !== undefined) {
      order.customerPhone = input.customerPhone.trim() || undefined;
    }
    if (input.fulfillmentMethod !== undefined) {
      order.fulfillmentMethod = input.fulfillmentMethod;
    }
    if (input.deviceCategory !== undefined) {
      order.device.category = input.deviceCategory;
    }
    if (input.deviceBrand !== undefined && input.deviceBrand.trim()) {
      order.device.brand = input.deviceBrand.trim();
    }
    if (input.deviceModel !== undefined && input.deviceModel.trim()) {
      order.device.model = input.deviceModel.trim();
    }
    if (input.serialNumber !== undefined) {
      order.device.serialNumber = input.serialNumber.trim() || undefined;
    }
    if (input.issueDescription !== undefined && input.issueDescription.trim()) {
      order.device.issueDescription = input.issueDescription.trim();
    }
    if (input.suspectedFault !== undefined && input.suspectedFault.trim()) {
      order.diagnostic.suspectedFault = input.suspectedFault.trim();
    }
    if (input.technicianNotes !== undefined) {
      order.diagnostic.technicianNotes = input.technicianNotes.trim() || undefined;
    }
    if (typeof input.minPriceUsd === 'number' && input.minPriceUsd > 0) {
      order.quote.minPriceUsd = Math.round(input.minPriceUsd);
      order.diagnostic.minPriceUsd = Math.round(input.minPriceUsd);
    }
    if (typeof input.maxPriceUsd === 'number' && input.maxPriceUsd > 0) {
      order.quote.maxPriceUsd = Math.round(input.maxPriceUsd);
      order.diagnostic.maxPriceUsd = Math.round(input.maxPriceUsd);
    }
    if (input.finalPriceUsd === null) {
      delete order.quote.finalPriceUsd;
    } else if (typeof input.finalPriceUsd === 'number' && input.finalPriceUsd > 0) {
      order.quote.finalPriceUsd = Math.round(input.finalPriceUsd);
      const currentReceipt = resolveOrderReceipt(order);
      order.paymentReceipt = {
        ...currentReceipt,
        amountUsd: order.quote.finalPriceUsd,
      };
    }
    if (input.estimatedDays !== undefined && input.estimatedDays.trim()) {
      order.quote.estimatedDays = input.estimatedDays.trim();
      order.diagnostic.estimatedDays = input.estimatedDays.trim();
    }

    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `Datos de la orden modificados con autorización de PIN Admin Máster (${input.actorName}).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[idx] = order;
    writeDb(db);
    return order;
  }

  async setOrderArchived(input: {
    orderKey: string;
    archived: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const idx = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (idx === -1) return null;

    const order = db.orders[idx];
    const now = new Date().toISOString();
    order.archived = input.archived;
    if (input.archived) {
      order.archivedAt = now;
      order.archivedById = input.actorId;
      order.archivedByName = input.actorName;
    } else {
      delete order.archivedAt;
      delete order.archivedById;
      delete order.archivedByName;
    }
    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: input.archived
        ? `Orden archivada por ${input.actorName}. Movida a Archivadas del Admin Máster.`
        : `Orden restaurada desde Archivadas por ${input.actorName}.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[idx] = order;
    writeDb(db);
    return order;
  }

  async deleteOrderPermanently(orderKey: string): Promise<boolean> {
    const db = readDb();
    const normalized = normalizeOrderKey(orderKey);
    const target = db.orders.find(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (!target) return false;

    db.orders = db.orders.filter((o) => o.orderNumber !== target.orderNumber);
    db.maintenanceAppointments = (db.maintenanceAppointments || []).filter(
      (a) => a.orderNumber !== target.orderNumber
    );
    writeDb(db);
    return true;
  }

  async assignOrderToTechnician(input: {
    orderKey: string;
    technicianId: string | null;
    technicianName?: string;
    action?: 'ASSIGN' | 'CLAIM' | 'UNASSIGN';
    onlyIfAvailable?: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<{ order: RepairOrder | null; alreadyClaimed?: boolean }> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return { order: null };

    const order = db.orders[index];
    if (
      input.onlyIfAvailable &&
      order.assignedTechnicianId &&
      order.assignedTechnicianId !== input.technicianId
    ) {
      return { order, alreadyClaimed: true };
    }

    const now = new Date().toISOString();
    if (input.technicianId) {
      const resolvedName = input.technicianName?.trim() || 'Técnico';
      order.assignedTechnicianId = input.technicianId;
      order.assignedTechnicianName = resolvedName;
      order.lastAssignedTechnicianName = resolvedName;
      order.assignedAt = now;
      order.claimStatus = 'CLAIMED';
    } else {
      if (order.assignedTechnicianName?.trim()) {
        order.lastAssignedTechnicianName = order.assignedTechnicianName.trim();
      }
      delete order.assignedTechnicianId;
      delete order.assignedTechnicianName;
      delete order.assignedAt;
      order.claimStatus = 'AVAILABLE';
    }
    order.updatedAt = now;

    db.orders[index] = order;
    writeDb(db);
    return { order };
  }

  async approveOrRejectQuote(input: {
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
  }): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );

    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();

    if (input.claimOwner) {
      order.userId = input.claimOwner.userId;
      if (input.claimOwner.customerName.trim()) {
        order.customerName = input.claimOwner.customerName.trim();
      }
      if (input.claimOwner.customerEmail.trim()) {
        order.customerEmail = input.claimOwner.customerEmail.trim().toLowerCase();
      }
      if (input.claimOwner.customerPhone?.trim()) {
        order.customerPhone = input.claimOwner.customerPhone.trim();
      }
    }

    order.quote.status = input.decision;
    if (input.decision === 'APPROVED') {
      order.quote.approvedAt = now;
      if (
        order.evaluationStatus === 'EVALUATION_APPROVED' ||
        order.evaluationStatus === 'PENDING_EVALUATION'
      ) {
        order.evaluationStatus = 'CLIENT_ACCEPTED';
      }
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }
    } else if (input.decision === 'REJECTED') {
      if (
        order.evaluationStatus === 'EVALUATION_APPROVED' ||
        order.evaluationStatus === 'PENDING_EVALUATION' ||
        order.evaluationStatus === 'CLIENT_ACCEPTED'
      ) {
        order.evaluationStatus = 'CLIENT_REJECTED';
        order.archived = true;
        order.archivedAt = now;
        order.archivedById = input.actorId;
        order.archivedByName = input.actorName;
      }
    }
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note:
        input.decision === 'APPROVED'
          ? `Cliente aprobó la evaluación y precio final${order.quote.finalPriceUsd ? ` de $${order.quote.finalPriceUsd} USD` : ''}. Reparación autorizada.`
          : 'Cliente rechazó la oferta de reparación.',
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async submitTechnicalEvaluation(
    input: SubmitTechnicalEvaluationInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const cleanedParts = input.requiredParts.map((p) => p.trim()).filter(Boolean);
    const cleanedSteps = input.repairPlan
      .map((s) => ({ title: s.title.trim(), detail: s.detail.trim() }))
      .filter((s) => s.title.length > 0);
    const roundedFinal = Math.max(1, Math.round(input.finalPriceUsd * 100) / 100);

    order.diagnostic = {
      aiProvider: 'technician-direct-evaluation',
      isDemoFallback: false,
      suspectedFault: input.suspectedFault.trim(),
      severity: input.severity,
      confidenceScore: 100,
      requiredParts: cleanedParts,
      technicalSummary: input.technicalSummary.trim(),
      repairPlan: cleanedSteps,
      microsolderingLikely: input.microsolderingLikely,
      minPriceUsd: roundedFinal,
      maxPriceUsd: roundedFinal,
      estimatedDays: input.estimatedDays.trim(),
      technicianNotes: input.technicianNotes?.trim() || undefined,
    };

    order.quote = {
      ...order.quote,
      minPriceUsd: roundedFinal,
      maxPriceUsd: roundedFinal,
      finalPriceUsd: roundedFinal,
      estimatedDays: input.estimatedDays.trim(),
      status: 'AWAITING_CLIENT',
      approvedAt: undefined,
    };

    const receipt = resolveOrderReceipt(order);
    order.paymentReceipt = {
      ...receipt,
      amountUsd: roundedFinal,
    };

    order.evaluationStatus = 'EVALUATION_APPROVED';
    order.evaluationApprovedAt = now;
    order.evaluationApprovedById = input.actorId;
    order.evaluationApprovedByName = input.actorName;
    order.updatedAt = now;

    if (!order.assignedTechnicianId && input.actorId) {
      order.assignedTechnicianId = input.actorId;
      order.assignedTechnicianName = input.actorName;
      order.lastAssignedTechnicianName = input.actorName;
      order.assignedAt = now;
      order.claimStatus = 'CLAIMED';
    }

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `Evaluación técnica aprobada por ${input.actorName} (${cleanedSteps.length} pasos · Precio final: $${roundedFinal} USD). Esperando respuesta del cliente.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async confirmOrderFulfillment(
    input: ConfirmOrderFulfillmentInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const workshopAddress = db.workshopAddress ?? DEFAULT_WORKSHOP_ADDRESS;
    const hadPriorChoice =
      order.evaluationStatus === 'FULFILLMENT_CONFIRMED' ||
      Boolean(order.shippingLabel) ||
      Boolean(order.localPickup);
    const isChangingMethod =
      hadPriorChoice && order.fulfillmentMethod !== input.fulfillmentMethod;

    if (input.customerName?.trim()) order.customerName = input.customerName.trim();
    if (input.customerEmail?.trim()) {
      order.customerEmail = input.customerEmail.trim().toLowerCase();
    }
    if (input.customerPhone !== undefined) {
      order.customerPhone = input.customerPhone.trim() || undefined;
    }

    order.fulfillmentMethod = input.fulfillmentMethod;
    order.upsDispatch = undefined;
    order.shippingAddress =
      input.fulfillmentMethod === 'UPS_SHIPPING'
        ? input.shippingAddress
        : undefined;

    const isLocalPickupRequest =
      input.fulfillmentMethod === 'LOCAL_PICKUP' && Boolean(input.localPickup);

    if (input.fulfillmentMethod === 'UPS_SHIPPING') {
      order.shippingLabel = createUpsPrepaidLabel({
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        customerName: order.customerName,
        category: order.device.category,
        shippingAddress: order.shippingAddress,
        workshopAddress,
      });
      order.localPickup = undefined;
    } else if (isLocalPickupRequest && input.localPickup) {
      order.shippingLabel = undefined;
      order.localPickup = {
        pickupAddress: {
          streetAddress: input.localPickup.pickupAddress.streetAddress.trim(),
          city: input.localPickup.pickupAddress.city.trim(),
          state: input.localPickup.pickupAddress.state.trim().toUpperCase(),
          zipCode: input.localPickup.pickupAddress.zipCode.trim(),
          referenceNotes:
            input.localPickup.pickupAddress.referenceNotes?.trim() || undefined,
        },
        deliveryAddress: {
          streetAddress: input.localPickup.deliveryAddress.streetAddress.trim(),
          city: input.localPickup.deliveryAddress.city.trim(),
          state: input.localPickup.deliveryAddress.state.trim().toUpperCase(),
          zipCode: input.localPickup.deliveryAddress.zipCode.trim(),
          referenceNotes:
            input.localPickup.deliveryAddress.referenceNotes?.trim() || undefined,
        },
        sameAddress: Boolean(input.localPickup.sameAddress),
        technicianAccepted: false,
        clientAccepted: false,
        status: 'AWAITING_TECH_QUOTE',
      };
    } else {
      order.shippingLabel = undefined;
      order.localPickup = undefined;
    }

    order.quote.status = 'APPROVED';
    if (!order.quote.approvedAt) {
      order.quote.approvedAt = now;
    }

    const baseAmount = order.quote.finalPriceUsd ?? order.quote.minPriceUsd;
    if (isLocalPickupRequest) {
      order.evaluationStatus = 'CLIENT_ACCEPTED';
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }
      if (baseAmount > 0) {
        const receipt = resolveOrderReceipt(order);
        const recalculated = calculateOrderPaymentBreakdown(order, {
          repairCostUsd: baseAmount,
          travelFeeUsd: 0,
        });
        order.paymentReceipt = {
          ...receipt,
          repairCostUsd: recalculated.repairCostUsd,
          travelFeeUsd: recalculated.travelFeeUsd,
          subtotalUsd: recalculated.subtotalUsd,
          taxRate: recalculated.taxRate,
          taxAmountUsd: recalculated.taxAmountUsd,
          amountUsd: recalculated.totalUsd,
        };
      }
    } else {
      order.evaluationStatus = 'FULFILLMENT_CONFIRMED';
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }
      if (baseAmount > 0) {
        const receipt = resolveOrderReceipt(order);
        const recalculated = calculateOrderPaymentBreakdown(order, {
          repairCostUsd: baseAmount,
          travelFeeUsd: 0,
        });
        order.paymentReceipt = {
          ...receipt,
          repairCostUsd: recalculated.repairCostUsd,
          travelFeeUsd: recalculated.travelFeeUsd,
          subtotalUsd: recalculated.subtotalUsd,
          taxRate: recalculated.taxRate,
          taxAmountUsd: recalculated.taxAmountUsd,
          amountUsd: recalculated.totalUsd,
        };
      }
    }
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note:
        input.fulfillmentMethod === 'UPS_SHIPPING' && order.shippingLabel
          ? isChangingMethod
            ? `Cliente cambió el método de entrega a Envío Nacional UPS (${order.shippingLabel.upsTrackingNumber}).`
            : `Cliente confirmó entrega vía UPS Ground (${order.shippingLabel.upsTrackingNumber}) tras aprobar el precio final.`
          : isLocalPickupRequest && order.localPickup
            ? isChangingMethod
              ? `Cliente cambió el método de entrega a Retiro y Entrega Local (Recogida: ${order.localPickup.pickupAddress.streetAddress}, ${order.localPickup.pickupAddress.city} · Entrega: ${order.localPickup.deliveryAddress.streetAddress}, ${order.localPickup.deliveryAddress.city}). Esperando tarifa del técnico.`
              : `Cliente solicitó Retiro y Entrega Local (Recogida: ${order.localPickup.pickupAddress.streetAddress}, ${order.localPickup.pickupAddress.city} · Entrega: ${order.localPickup.deliveryAddress.streetAddress}, ${order.localPickup.deliveryAddress.city}). Esperando tarifa del técnico.`
            : isChangingMethod
              ? `Cliente cambió el método de entrega a Visita en el Taller (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`
              : `Cliente confirmó visita directa en taller (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async setLocalPickupTechnicianQuote(
    input: LocalPickupTechnicianQuoteInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (!order.localPickup) return null;

    const now = new Date().toISOString();
    const roundedFee = Math.max(0, Math.round(input.feeUsd * 100) / 100);

    order.localPickup = {
      ...order.localPickup,
      feeUsd: roundedFee,
      technicianNotes: input.technicianNotes?.trim() || undefined,
      technicianAccepted: true,
      technicianAcceptedAt: now,
      technicianAcceptedById: input.actorId,
      technicianAcceptedByName: input.actorName,
      clientAccepted: false,
      clientAcceptedAt: undefined,
      status: 'AWAITING_CLIENT_ACCEPTANCE',
    };
    order.evaluationStatus = 'CLIENT_ACCEPTED';
    if (order.currentStage === 'ORDER_CREATED') {
      order.currentStage = 'IN_TRANSIT_RECEIVED';
    }
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `${input.actorName} estableció y aceptó la tarifa de Recogida y Entrega Local ($${roundedFee} USD). Esperando aceptación del cliente.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async respondToLocalPickupQuote(
    input: LocalPickupClientDecisionInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (!order.localPickup) return null;

    const now = new Date().toISOString();

    if (input.decision === 'ACCEPT') {
      if (!order.localPickup.technicianAccepted) {
        return null;
      }
      const fee = order.localPickup.feeUsd ?? 0;
      const baseRepair = order.quote.finalPriceUsd ?? order.quote.minPriceUsd ?? 0;

      order.localPickup = {
        ...order.localPickup,
        clientAccepted: true,
        clientAcceptedAt: now,
        devicePickedUp: false,
        devicePickedUpAt: undefined,
        status: 'MUTUALLY_ACCEPTED',
      };
      order.evaluationStatus = 'FULFILLMENT_CONFIRMED';
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }

      const receipt = resolveOrderReceipt(order);
      const recalculated = calculateOrderPaymentBreakdown(order, {
        repairCostUsd: baseRepair,
        travelFeeUsd: fee,
      });
      order.paymentReceipt = {
        ...receipt,
        repairCostUsd: recalculated.repairCostUsd,
        travelFeeUsd: recalculated.travelFeeUsd,
        subtotalUsd: recalculated.subtotalUsd,
        taxRate: recalculated.taxRate,
        taxAmountUsd: recalculated.taxAmountUsd,
        amountUsd: recalculated.totalUsd,
      };
    } else {
      order.localPickup = {
        ...order.localPickup,
        clientAccepted: false,
        clientAcceptedAt: undefined,
        status: 'DECLINED',
      };
      order.evaluationStatus = 'CLIENT_ACCEPTED';
    }

    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note:
        input.decision === 'ACCEPT'
          ? `Recogida local confirmada (tarifa: $${order.localPickup.feeUsd ?? 0} USD). Técnico en camino a recoger tu dispositivo.`
          : 'Cliente rechazó la tarifa de Recogida y Entrega Local. Puede elegir otro método o actualizar direcciones.',
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async markLocalPickupDeviceCollected(
    input: LocalPickupDeviceCollectedInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (order.fulfillmentMethod !== 'LOCAL_PICKUP' || !order.localPickup) {
      return null;
    }

    const now = new Date().toISOString();
    const collected = input.collected !== false;
    order.localPickup = {
      ...order.localPickup,
      devicePickedUp: collected,
      devicePickedUpAt: collected ? now : undefined,
      devicePickedUpById: collected ? input.actorId : undefined,
      devicePickedUpByName: collected ? input.actorName : undefined,
    };
    if (order.currentStage === 'ORDER_CREATED') {
      order.currentStage = 'IN_TRANSIT_RECEIVED';
    }
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: collected
        ? 'Dispositivo recogido en el domicilio del cliente. De regreso hacia el taller UniversSolder.'
        : 'Regresado a sub-etapa de ida a recoger el dispositivo.',
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async submitUpsTrackingNumber(
    input: SubmitUpsTrackingInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    if (order.fulfillmentMethod !== 'UPS_SHIPPING') {
      return null;
    }

    const now = new Date().toISOString();
    const cleaned = input.trackingNumber
      ? input.trackingNumber.trim().toUpperCase().replace(/\s+/g, '')
      : null;

    if (cleaned) {
      order.upsDispatch = {
        trackingNumber: cleaned,
        dispatchedAt: now,
        dispatchedById: input.actorId,
        dispatchedByName: input.actorName,
      };
      if (order.shippingLabel) {
        order.shippingLabel = {
          ...order.shippingLabel,
          upsTrackingNumber: cleaned,
        };
      }
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }
    } else {
      order.upsDispatch = undefined;
    }
    order.updatedAt = now;

    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: cleaned
        ? `Cliente registró número de rastreo UPS (${cleaned}). Paquete enviado hacia el taller UniversSolder.`
        : `Número de rastreo UPS restablecido por ${input.actorName}. El cliente puede actualizar el envío o cambiar el método de entrega.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async addOrderHistoryComment(
    input: AddOrderHistoryCommentInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const trimmed = input.comment.trim();
    if (!trimmed) return order;

    const now = new Date().toISOString();
    order.updatedAt = now;
    order.statusHistory.push({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: trimmed,
      isExtraComment: true,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL',
      createdAt: now,
    });

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async updateOrderRepairPhotos(
    input: UpdateRepairPhotosInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const current = { ...(order.repairPhotos ?? {}) };

    if (input.beforePhoto !== undefined) {
      if (input.beforePhoto === null) {
        delete current.beforePhoto;
        delete current.beforeUploadedAt;
        delete current.beforeUploadedByName;
      } else {
        current.beforePhoto = input.beforePhoto;
        current.beforeUploadedAt = now;
        current.beforeUploadedByName = input.actorName;
      }
    }

    if (input.afterPhoto !== undefined) {
      if (input.afterPhoto === null) {
        delete current.afterPhoto;
        delete current.afterUploadedAt;
        delete current.afterUploadedByName;
      } else {
        current.afterPhoto = input.afterPhoto;
        current.afterUploadedAt = now;
        current.afterUploadedByName = input.actorName;
      }
    }

    order.repairPhotos =
      current.beforePhoto || current.afterPhoto ? current : undefined;
    order.updatedAt = now;

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async updateOrderFinalRepairSummary(
    input: UpdateFinalRepairSummaryInput
  ): Promise<RepairOrder | null> {
    const db = readDb();
    const normalized = normalizeOrderKey(input.orderKey);
    const index = db.orders.findIndex(
      (o) =>
        normalizeOrderKey(o.orderNumber) === normalized ||
        normalizeOrderKey(o.barcodeId) === normalized
    );
    if (index === -1) return null;

    const order = db.orders[index];
    const now = new Date().toISOString();
    const trimmed = input.summary.trim();
    if (trimmed) {
      order.finalRepairSummary = trimmed;
      order.finalRepairSummaryUpdatedAt = now;
      order.finalRepairSummaryUpdatedByName = input.actorName;
    } else {
      order.finalRepairSummary = undefined;
      order.finalRepairSummaryUpdatedAt = undefined;
      order.finalRepairSummaryUpdatedByName = undefined;
    }
    order.updatedAt = now;

    db.orders[index] = order;
    writeDb(db);
    return order;
  }

  async getWebPushVapidConfig(): Promise<WebPushVapidConfig | null> {
    const db = readDb();
    return db.webPushVapidConfig ? { ...db.webPushVapidConfig } : null;
  }

  async saveWebPushVapidConfig(config: WebPushVapidConfig): Promise<WebPushVapidConfig> {
    const db = readDb();
    db.webPushVapidConfig = { ...config };
    writeDb(db);
    return db.webPushVapidConfig;
  }

  async savePushSubscription(
    input: SavePushSubscriptionInput
  ): Promise<WebPushSubscriptionRecord> {
    const db = readDb();
    if (!db.pushSubscriptions) db.pushSubscriptions = [];
    const endpoint = input.endpoint.trim();
    const id = `sub_${crypto
      .createHash('sha256')
      .update(endpoint)
      .digest('hex')
      .slice(0, 28)}`;
    const now = new Date().toISOString();
    const record: WebPushSubscriptionRecord = {
      id,
      userId: input.userId,
      role: input.role,
      userName: input.userName?.trim() || undefined,
      endpoint,
      keys: {
        p256dh: input.keys.p256dh.trim(),
        auth: input.keys.auth.trim(),
      },
      userAgent: input.userAgent?.slice(0, 220) || undefined,
      createdAt: now,
      updatedAt: now,
    };
    const idx = db.pushSubscriptions.findIndex((s) => s.id === id || s.endpoint === endpoint);
    if (idx >= 0) {
      db.pushSubscriptions[idx] = { ...record, createdAt: db.pushSubscriptions[idx].createdAt };
    } else {
      db.pushSubscriptions.push(record);
    }
    writeDb(db);
    return record;
  }

  async deletePushSubscription(endpoint: string, userId?: string): Promise<boolean> {
    const db = readDb();
    if (!db.pushSubscriptions) return false;
    const target = endpoint.trim();
    const before = db.pushSubscriptions.length;
    db.pushSubscriptions = db.pushSubscriptions.filter((s) => {
      if (s.endpoint !== target) return true;
      if (userId && s.userId !== userId) return true;
      return false;
    });
    if (db.pushSubscriptions.length === before) return false;
    writeDb(db);
    return true;
  }

  async listPushSubscriptions(filter?: {
    roles?: UserRole[];
    userId?: string;
  }): Promise<WebPushSubscriptionRecord[]> {
    const db = readDb();
    let list = [...(db.pushSubscriptions ?? [])];
    if (filter?.roles && filter.roles.length > 0) {
      list = list.filter((s) => filter.roles!.includes(s.role));
    }
    if (filter?.userId) {
      list = list.filter((s) => s.userId === filter.userId);
    }
    return list;
  }
}

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getApps as getClientApps, initializeApp as initClientApp } from 'firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore as getClientFirestore,
  limit,
  query as fsQuery,
  setDoc,
  where,
  writeBatch,
  type Firestore as ClientFirestore,
} from 'firebase/firestore';
import {
  type Firestore as AdminFirestore,
  type Query as AdminQuery,
} from 'firebase-admin/firestore';
import {
  getFirebaseAdminFirestore,
  isFirebaseAdminConfigured,
} from '@/lib/firebase-admin';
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
import { buildSeedData, DEFAULT_DEMO_TECH_PIN, stripUndefined } from './seed-data';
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

function hasAdminCredentials(): boolean {
  return isFirebaseAdminConfigured();
}

function getAdminDb(): AdminFirestore {
  const db = getFirebaseAdminFirestore();
  if (!db) {
    throw new Error('Firebase Admin SDK no configurado.');
  }
  return db;
}

function getWebFirestoreDb(): ClientFirestore {
  const existing = getClientApps().find((a) => a.name === 'snapfix-workshop-server');
  const app =
    existing ??
    initClientApp(
      {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        projectId:
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
      },
      'snapfix-workshop-server'
    );
  return getClientFirestore(app);
}

const seedGlobal = globalThis as unknown as {
  __snapfixFirestoreSeedPromise?: Promise<void> | null;
};

/**
 * Repositorio Cloud Firestore dual:
 * - Usa Firebase Admin SDK automáticamente si hay Service Account (FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY).
 * - Si no hay Service Account, usa Firebase Web/JS SDK con la configuración del proyecto en .env.local.
 */
export class FirestoreRepository implements SnapFixRepository {
  private ensureSeeded(): Promise<void> {
    if (!seedGlobal.__snapfixFirestoreSeedPromise) {
      seedGlobal.__snapfixFirestoreSeedPromise = this.seedIfEmpty().catch((err) => {
        // Permite reintentar si falló por red/reglas temporales
        seedGlobal.__snapfixFirestoreSeedPromise = null;
        throw err;
      });
    }
    return seedGlobal.__snapfixFirestoreSeedPromise;
  }

  private async seedIfEmpty(): Promise<void> {
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const existingUsers = await db.collection('users').limit(1).get();
      if (!existingUsers.empty) return;

      const { users, orders } = buildSeedData();
      const batch = db.batch();
      for (const user of users) {
        batch.set(db.collection('users').doc(user.id), stripUndefined(user));
      }
      for (const order of orders) {
        this.queueOrderWritesAdmin(db, batch, order);
      }
      await batch.commit();
      return;
    }

    const db = getWebFirestoreDb();
    const existingUsers = await getDocs(fsQuery(collection(db, 'users'), limit(1)));
    if (!existingUsers.empty) return;

    const { users, orders } = buildSeedData();
    const batch = writeBatch(db);
    for (const user of users) {
      batch.set(doc(db, 'users', user.id), stripUndefined(user));
    }
    for (const order of orders) {
      this.queueOrderWritesClient(db, batch, order);
    }
    await batch.commit();
  }

  private queueOrderWritesAdmin(
    db: AdminFirestore,
    batch: FirebaseFirestore.WriteBatch,
    order: RepairOrder
  ) {
    const clean = stripUndefined(order);
    batch.set(db.collection('orders').doc(order.orderNumber), clean);
    batch.set(db.collection('barcodeIndex').doc(order.barcodeId), {
      barcodeId: order.barcodeId,
      orderNumber: order.orderNumber,
      upsTrackingNumber: order.shippingLabel?.upsTrackingNumber ?? null,
      warrantyCode: order.warranty?.warrantyCode ?? null,
    });
    if (order.warranty?.warrantyCode) {
      batch.set(db.collection('barcodeIndex').doc(order.warranty.warrantyCode), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        warrantyCode: order.warranty.warrantyCode,
        kind: 'WARRANTY',
      });
    }
    if (order.shippingLabel) {
      batch.set(db.collection('barcodeIndex').doc(order.shippingLabel.upsTrackingNumber), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        upsTrackingNumber: order.shippingLabel.upsTrackingNumber,
      });
      batch.set(
        db.collection('shippingLabels').doc(order.orderNumber),
        stripUndefined(order.shippingLabel)
      );
    }
    batch.set(
      db.collection('diagnostics').doc(order.orderNumber),
      stripUndefined({
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        ...order.diagnostic,
      })
    );
    batch.set(
      db.collection('quotes').doc(order.orderNumber),
      stripUndefined({
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        ...order.quote,
      })
    );
    for (const event of order.statusHistory) {
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        stripUndefined(event)
      );
    }
  }

  private queueOrderWritesClient(
    db: ClientFirestore,
    batch: ReturnType<typeof writeBatch>,
    order: RepairOrder
  ) {
    const clean = stripUndefined(order);
    batch.set(doc(db, 'orders', order.orderNumber), clean);
    batch.set(doc(db, 'barcodeIndex', order.barcodeId), {
      barcodeId: order.barcodeId,
      orderNumber: order.orderNumber,
      upsTrackingNumber: order.shippingLabel?.upsTrackingNumber ?? null,
      warrantyCode: order.warranty?.warrantyCode ?? null,
    });
    if (order.warranty?.warrantyCode) {
      batch.set(doc(db, 'barcodeIndex', order.warranty.warrantyCode), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        warrantyCode: order.warranty.warrantyCode,
        kind: 'WARRANTY',
      });
    }
    if (order.shippingLabel) {
      batch.set(doc(db, 'barcodeIndex', order.shippingLabel.upsTrackingNumber), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        upsTrackingNumber: order.shippingLabel.upsTrackingNumber,
      });
      batch.set(
        doc(db, 'shippingLabels', order.orderNumber),
        stripUndefined(order.shippingLabel)
      );
    }
    batch.set(
      doc(db, 'diagnostics', order.orderNumber),
      stripUndefined({
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        ...order.diagnostic,
      })
    );
    batch.set(
      doc(db, 'quotes', order.orderNumber),
      stripUndefined({
        orderNumber: order.orderNumber,
        barcodeId: order.barcodeId,
        ...order.quote,
      })
    );
    for (const event of order.statusHistory) {
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        stripUndefined(event)
      );
    }
  }

  async findUsersByEmail(email: string): Promise<StoredUser[]> {
    await this.ensureSeeded();
    const target = email.trim().toLowerCase();
    if (!target) return [];

    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('users')
        .where('email', '==', target)
        .get();
      return snap.docs.map((d) => d.data() as StoredUser);
    }

    const db = getWebFirestoreDb();
    const snap = await getDocs(
      fsQuery(collection(db, 'users'), where('email', '==', target))
    );
    return snap.docs.map((d) => d.data() as StoredUser);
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
    await this.ensureSeeded();
    const target = firebaseUid.trim();
    if (!target) return null;

    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('users')
        .where('firebaseUid', '==', target)
        .get();
      const matches = snap.docs.map((d) => d.data() as StoredUser);
      return matches.find((u) => u.role === role) ?? null;
    }

    const db = getWebFirestoreDb();
    const snap = await getDocs(
      fsQuery(collection(db, 'users'), where('firebaseUid', '==', target))
    );
    const matches = snap.docs.map((d) => d.data() as StoredUser);
    return matches.find((u) => u.role === role) ?? null;
  }

  async findUserByPhoneAndRole(
    phone: string,
    role: UserRole,
    excludeUserId?: string
  ): Promise<StoredUser | null> {
    const target = normalizePhone(phone);
    if (!target) return null;

    const usersInRole = await this.listUsersByRoles([role]);
    return (
      usersInRole.find(
        (u) =>
          (!excludeUserId || u.id !== excludeUserId) &&
          normalizePhone(u.phone) === target
      ) ?? null
    );
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    await this.ensureSeeded();

    if (hasAdminCredentials()) {
      const snap = await getAdminDb().collection('users').doc(id).get();
      return snap.exists ? (snap.data() as StoredUser) : null;
    }

    const snap = await getDoc(doc(getWebFirestoreDb(), 'users', id));
    return snap.exists() ? (snap.data() as StoredUser) : null;
  }

  async listUsersByRoles(roles: UserRole[]): Promise<StoredUser[]> {
    await this.ensureSeeded();
    let users: StoredUser[] = [];

    if (hasAdminCredentials()) {
      const snap = await getAdminDb().collection('users').get();
      users = snap.docs.map((d) => d.data() as StoredUser);
    } else {
      const snap = await getDocs(collection(getWebFirestoreDb(), 'users'));
      users = snap.docs.map((d) => d.data() as StoredUser);
    }

    return users
      .filter((u) => roles.includes(u.role))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createUser(input: CreateUserInput): Promise<StoredUser> {
    await this.ensureSeeded();
    const id = input.id?.trim() || `usr_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const user: StoredUser = stripUndefined({
      id,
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
    });

    if (hasAdminCredentials()) {
      await getAdminDb().collection('users').doc(id).set(user);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'users', id), user);
    }
    return user;
  }

  async updateUser(id: string, patch: UpdateUserPatch): Promise<StoredUser | null> {
    const existing = await this.findUserById(id);
    if (!existing) return null;

    const updated: StoredUser = stripUndefined({
      ...existing,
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
    });

    if (hasAdminCredentials()) {
      await getAdminDb().collection('users').doc(id).set(updated);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'users', id), updated);
    }
    return updated;
  }

  async deleteUser(id: string): Promise<boolean> {
    const existing = await this.findUserById(id);
    if (!existing) return false;

    if (hasAdminCredentials()) {
      await getAdminDb().collection('users').doc(id).delete();
    } else {
      await deleteDoc(doc(getWebFirestoreDb(), 'users', id));
    }
    return true;
  }

  async getWorkshopTechPinHash(): Promise<string> {
    await this.ensureSeeded();
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const snap = await db.collection('securityConfig').doc('workshopTechPin').get();
      if (snap.exists && typeof snap.data()?.pinHash === 'string') {
        return snap.data()!.pinHash as string;
      }
      const defaultHash = await bcrypt.hash(DEFAULT_DEMO_TECH_PIN, 10);
      await db.collection('securityConfig').doc('workshopTechPin').set({
        pinHash: defaultHash,
        pinEncrypted: encryptPin(DEFAULT_DEMO_TECH_PIN),
        updatedAt: new Date().toISOString(),
      });
      return defaultHash;
    }

    const db = getWebFirestoreDb();
    const ref = doc(db, 'securityConfig', 'workshopTechPin');
    const snap = await getDoc(ref);
    if (snap.exists() && typeof snap.data()?.pinHash === 'string') {
      return snap.data().pinHash as string;
    }
    const defaultHash = await bcrypt.hash(DEFAULT_DEMO_TECH_PIN, 10);
    await setDoc(ref, {
      pinHash: defaultHash,
      pinEncrypted: encryptPin(DEFAULT_DEMO_TECH_PIN),
      updatedAt: new Date().toISOString(),
    });
    return defaultHash;
  }

  async getWorkshopTechPinEncrypted(): Promise<string | null> {
    await this.ensureSeeded();
    let pinHash: string | null = null;
    let pinEncrypted: string | null = null;

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const snap = await db.collection('securityConfig').doc('workshopTechPin').get();
      if (!snap.exists) {
        const defaultHash = await bcrypt.hash(DEFAULT_DEMO_TECH_PIN, 10);
        const encrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
        await db.collection('securityConfig').doc('workshopTechPin').set({
          pinHash: defaultHash,
          pinEncrypted: encrypted,
          updatedAt: new Date().toISOString(),
        });
        return encrypted;
      }
      pinHash = typeof snap.data()?.pinHash === 'string' ? (snap.data()!.pinHash as string) : null;
      pinEncrypted =
        typeof snap.data()?.pinEncrypted === 'string'
          ? (snap.data()!.pinEncrypted as string)
          : null;
    } else {
      const db = getWebFirestoreDb();
      const ref = doc(db, 'securityConfig', 'workshopTechPin');
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const defaultHash = await bcrypt.hash(DEFAULT_DEMO_TECH_PIN, 10);
        const encrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
        await setDoc(ref, {
          pinHash: defaultHash,
          pinEncrypted: encrypted,
          updatedAt: new Date().toISOString(),
        });
        return encrypted;
      }
      pinHash = typeof snap.data()?.pinHash === 'string' ? (snap.data().pinHash as string) : null;
      pinEncrypted =
        typeof snap.data()?.pinEncrypted === 'string'
          ? (snap.data().pinEncrypted as string)
          : null;
    }

    if (pinEncrypted) return pinEncrypted;

    if (pinHash && (await bcrypt.compare(DEFAULT_DEMO_TECH_PIN, pinHash))) {
      const encrypted = encryptPin(DEFAULT_DEMO_TECH_PIN);
      await this.setWorkshopTechPinHash(pinHash, encrypted);
      return encrypted;
    }

    return null;
  }

  async setWorkshopTechPinHash(pinHash: string, pinEncrypted?: string): Promise<void> {
    const payload = stripUndefined({
      pinHash,
      pinEncrypted,
      updatedAt: new Date().toISOString(),
    });
    if (hasAdminCredentials()) {
      await getAdminDb().collection('securityConfig').doc('workshopTechPin').set(payload);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'securityConfig', 'workshopTechPin'), payload);
    }
  }

  async getWorkshopAddress(): Promise<WorkshopAddress> {
    await this.ensureSeeded();
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('securityConfig')
        .doc('workshopAddress')
        .get();
      if (snap.exists) {
        const data = snap.data() as Partial<WorkshopAddress>;
        if (data.streetAddress && data.city && data.state && data.zipCode) {
          return {
            facilityName: data.facilityName || DEFAULT_WORKSHOP_ADDRESS.facilityName,
            streetAddress: data.streetAddress,
            city: data.city,
            state: data.state,
            zipCode: data.zipCode,
            phone: data.phone,
            hours: data.hours,
            updatedAt: data.updatedAt,
          };
        }
      }
      return { ...DEFAULT_WORKSHOP_ADDRESS };
    }

    const snap = await getDoc(doc(getWebFirestoreDb(), 'securityConfig', 'workshopAddress'));
    if (snap.exists()) {
      const data = snap.data() as Partial<WorkshopAddress>;
      if (data.streetAddress && data.city && data.state && data.zipCode) {
        return {
          facilityName: data.facilityName || DEFAULT_WORKSHOP_ADDRESS.facilityName,
          streetAddress: data.streetAddress,
          city: data.city,
          state: data.state,
          zipCode: data.zipCode,
          phone: data.phone,
          hours: data.hours,
          updatedAt: data.updatedAt,
        };
      }
    }
    return { ...DEFAULT_WORKSHOP_ADDRESS };
  }

  async setWorkshopAddress(address: WorkshopAddress): Promise<WorkshopAddress> {
    const saved: WorkshopAddress = stripUndefined({
      facilityName: address.facilityName.trim(),
      streetAddress: address.streetAddress.trim(),
      city: address.city.trim(),
      state: address.state.trim().toUpperCase(),
      zipCode: address.zipCode.trim(),
      phone: address.phone?.trim() || undefined,
      hours: address.hours?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
    if (hasAdminCredentials()) {
      await getAdminDb().collection('securityConfig').doc('workshopAddress').set(saved);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'securityConfig', 'workshopAddress'), saved);
    }
    return saved;
  }

  async getFulfillmentMethodsConfig(): Promise<FulfillmentMethodsConfig> {
    await this.ensureSeeded();
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('securityConfig')
        .doc('fulfillmentMethods')
        .get();
      if (snap.exists) {
        const data = snap.data() as Partial<FulfillmentMethodsConfig>;
        return {
          UPS_SHIPPING: data.UPS_SHIPPING !== false,
          LOCAL_PICKUP: data.LOCAL_PICKUP !== false,
          OMAHA_DROPOFF: data.OMAHA_DROPOFF !== false,
          updatedAt: data.updatedAt,
          updatedBy: data.updatedBy,
        };
      }
      return { ...DEFAULT_FULFILLMENT_METHODS_CONFIG };
    }

    const snap = await getDoc(
      doc(getWebFirestoreDb(), 'securityConfig', 'fulfillmentMethods')
    );
    if (snap.exists()) {
      const data = snap.data() as Partial<FulfillmentMethodsConfig>;
      return {
        UPS_SHIPPING: data.UPS_SHIPPING !== false,
        LOCAL_PICKUP: data.LOCAL_PICKUP !== false,
        OMAHA_DROPOFF: data.OMAHA_DROPOFF !== false,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy,
      };
    }
    return { ...DEFAULT_FULFILLMENT_METHODS_CONFIG };
  }

  async setFulfillmentMethodsConfig(
    config: FulfillmentMethodsConfig
  ): Promise<FulfillmentMethodsConfig> {
    const saved: FulfillmentMethodsConfig = stripUndefined({
      UPS_SHIPPING: Boolean(config.UPS_SHIPPING),
      LOCAL_PICKUP: Boolean(config.LOCAL_PICKUP),
      OMAHA_DROPOFF: Boolean(config.OMAHA_DROPOFF),
      updatedBy: config.updatedBy?.trim() || undefined,
      updatedAt: config.updatedAt || new Date().toISOString(),
    });
    if (hasAdminCredentials()) {
      await getAdminDb()
        .collection('securityConfig')
        .doc('fulfillmentMethods')
        .set(saved);
    } else {
      await setDoc(
        doc(getWebFirestoreDb(), 'securityConfig', 'fulfillmentMethods'),
        saved
      );
    }
    return saved;
  }

  async getMarketingEmailConfig(): Promise<MarketingEmailConfig> {
    await this.ensureSeeded();
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('securityConfig')
        .doc('marketingEmail')
        .get();
      if (snap.exists) {
        const data = snap.data() as Partial<MarketingEmailConfig>;
        return {
          marketingEmail: data.marketingEmail || '',
          senderName: data.senderName || DEFAULT_MARKETING_EMAIL_CONFIG.senderName,
          smtpHost: data.smtpHost || '',
          smtpPort: data.smtpHost ? data.smtpPort || 587 : undefined,
          smtpSecure: data.smtpHost ? Boolean(data.smtpSecure) : false,
          smtpUser: data.smtpUser || '',
          smtpPasswordEncrypted: data.smtpPasswordEncrypted,
          hasSmtpPassword: Boolean(data.smtpPasswordEncrypted),
          updatedAt: data.updatedAt,
        };
      }
      return { ...DEFAULT_MARKETING_EMAIL_CONFIG };
    }

    const snap = await getDoc(doc(getWebFirestoreDb(), 'securityConfig', 'marketingEmail'));
    if (snap.exists()) {
      const data = snap.data() as Partial<MarketingEmailConfig>;
      return {
        marketingEmail: data.marketingEmail || '',
        senderName: data.senderName || DEFAULT_MARKETING_EMAIL_CONFIG.senderName,
        smtpHost: data.smtpHost || '',
        smtpPort: data.smtpHost ? data.smtpPort || 587 : undefined,
        smtpSecure: data.smtpHost ? Boolean(data.smtpSecure) : false,
        smtpUser: data.smtpUser || '',
        smtpPasswordEncrypted: data.smtpPasswordEncrypted,
        hasSmtpPassword: Boolean(data.smtpPasswordEncrypted),
        updatedAt: data.updatedAt,
      };
    }
    return { ...DEFAULT_MARKETING_EMAIL_CONFIG };
  }

  async setMarketingEmailConfig(
    input: UpdateMarketingEmailInput
  ): Promise<MarketingEmailConfig> {
    const existing = await this.getMarketingEmailConfig();
    let smtpPasswordEncrypted = existing.smtpPasswordEncrypted;
    if (input.clearSmtpPassword) {
      smtpPasswordEncrypted = undefined;
    } else if (input.smtpPassword?.trim()) {
      smtpPasswordEncrypted = encryptSecret(input.smtpPassword.trim());
    }

    const saved: MarketingEmailConfig = stripUndefined({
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
    });

    if (hasAdminCredentials()) {
      await getAdminDb().collection('securityConfig').doc('marketingEmail').set(saved);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'securityConfig', 'marketingEmail'), saved);
    }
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
    await this.ensureSeeded();
    let results: RepairOrder[] = [];
    const normalizedEmail = filter?.customerEmail?.trim().toLowerCase() || undefined;

    if (hasAdminCredentials()) {
      const col = getAdminDb().collection('orders');
      if (filter?.userId && normalizedEmail) {
        const [byIdSnap, byEmailSnap] = await Promise.all([
          col.where('userId', '==', filter.userId).get(),
          col.where('customerEmail', '==', normalizedEmail).get(),
        ]);
        const merged = new Map<string, RepairOrder>();
        for (const d of byIdSnap.docs) {
          const o = d.data() as RepairOrder;
          merged.set(o.orderNumber, o);
        }
        for (const d of byEmailSnap.docs) {
          const o = d.data() as RepairOrder;
          merged.set(o.orderNumber, o);
        }
        results = Array.from(merged.values());
        if (filter.assignedTechnicianId) {
          results = results.filter(
            (o) => o.assignedTechnicianId === filter.assignedTechnicianId
          );
        }
        if (filter.stage) {
          results = results.filter((o) => o.currentStage === filter.stage);
        }
      } else {
        let q: AdminQuery = col;
        if (filter?.userId) q = q.where('userId', '==', filter.userId);
        if (normalizedEmail) q = q.where('customerEmail', '==', normalizedEmail);
        if (filter?.assignedTechnicianId) {
          q = q.where('assignedTechnicianId', '==', filter.assignedTechnicianId);
        }
        if (filter?.stage) q = q.where('currentStage', '==', filter.stage);
        const snap = await q.get();
        results = snap.docs.map((d) => d.data() as RepairOrder);
      }
    } else {
      const db = getWebFirestoreDb();
      const ordersCol = collection(db, 'orders');
      if (filter?.userId && normalizedEmail) {
        const [byIdSnap, byEmailSnap] = await Promise.all([
          getDocs(fsQuery(ordersCol, where('userId', '==', filter.userId))),
          getDocs(fsQuery(ordersCol, where('customerEmail', '==', normalizedEmail))),
        ]);
        const merged = new Map<string, RepairOrder>();
        for (const d of byIdSnap.docs) {
          const o = d.data() as RepairOrder;
          merged.set(o.orderNumber, o);
        }
        for (const d of byEmailSnap.docs) {
          const o = d.data() as RepairOrder;
          merged.set(o.orderNumber, o);
        }
        results = Array.from(merged.values());
        if (filter.assignedTechnicianId) {
          results = results.filter(
            (o) => o.assignedTechnicianId === filter.assignedTechnicianId
          );
        }
        if (filter.stage) {
          results = results.filter((o) => o.currentStage === filter.stage);
        }
      } else {
        const constraints = [];
        if (filter?.userId) constraints.push(where('userId', '==', filter.userId));
        if (normalizedEmail) constraints.push(where('customerEmail', '==', normalizedEmail));
        if (filter?.assignedTechnicianId) {
          constraints.push(
            where('assignedTechnicianId', '==', filter.assignedTechnicianId)
          );
        }
        if (filter?.stage) constraints.push(where('currentStage', '==', filter.stage));
        const snap = await getDocs(
          constraints.length ? fsQuery(ordersCol, ...constraints) : ordersCol
        );
        results = snap.docs.map((d) => d.data() as RepairOrder);
      }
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
    await this.ensureSeeded();
    const key = normalizeOrderKey(orderKey);
    const fallbackOrderNumber = isWarrantyKey(key) ? key.replace(/^WAR-/, 'SFX-') : null;

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const directDoc = await db.collection('orders').doc(key).get();
      if (directDoc.exists) return directDoc.data() as RepairOrder;

      const indexDoc = await db.collection('barcodeIndex').doc(key).get();
      if (indexDoc.exists) {
        const mapped = indexDoc.data()?.orderNumber as string | undefined;
        if (mapped) {
          const orderDoc = await db.collection('orders').doc(mapped).get();
          if (orderDoc.exists) return orderDoc.data() as RepairOrder;
        }
      }

      if (fallbackOrderNumber) {
        const warrantyOrderDoc = await db
          .collection('orders')
          .doc(fallbackOrderNumber)
          .get();
        if (warrantyOrderDoc.exists) return warrantyOrderDoc.data() as RepairOrder;
      }
      return null;
    }

    const db = getWebFirestoreDb();
    const directDoc = await getDoc(doc(db, 'orders', key));
    if (directDoc.exists()) return directDoc.data() as RepairOrder;

    const indexDoc = await getDoc(doc(db, 'barcodeIndex', key));
    if (indexDoc.exists()) {
      const mapped = indexDoc.data()?.orderNumber as string | undefined;
      if (mapped) {
        const orderDoc = await getDoc(doc(db, 'orders', mapped));
        if (orderDoc.exists()) return orderDoc.data() as RepairOrder;
      }
    }

    if (fallbackOrderNumber) {
      const warrantyOrderDoc = await getDoc(doc(db, 'orders', fallbackOrderNumber));
      if (warrantyOrderDoc.exists()) return warrantyOrderDoc.data() as RepairOrder;
    }
    return null;
  }

  async createOrder(input: {
    userId: string;
    payload: CreateOrderPayload;
  }): Promise<RepairOrder> {
    await this.ensureSeeded();
    let orderNumber = generateOrderNumber();
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const existing = await this.findOrderByKey(orderNumber);
      if (!existing) break;
      orderNumber = generateOrderNumber();
    }
    const barcodeId = orderNumber;
    const now = new Date().toISOString();
    const workshopAddress = await this.getWorkshopAddress();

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

    const firstEvent = {
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber,
      barcodeId,
      stage: 'ORDER_CREATED' as const,
      note: isPendingEval
        ? 'Solicitud enviada para evaluación técnica directa en taller. Esperando que un técnico reclame la orden y genere el diagnóstico.'
        : shippingLabel
          ? `Orden creada con etiqueta prepagada UPS (${shippingLabel.upsTrackingNumber}) hacia ${workshopAddress.facilityName}.`
          : input.payload.fulfillmentMethod === 'LOCAL_PICKUP'
            ? `Orden creada para entrega / retiro en punto de recogida local (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`
            : `Orden creada para visita y entrega directa en taller (${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}).`,
      actorId: input.userId,
      actorName: input.payload.customerName.trim(),
      actorRole: 'CLIENT' as const,
      scannedVia: 'SYSTEM' as const,
      createdAt: now,
    };

    const order: RepairOrder = stripUndefined({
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
      statusHistory: [firstEvent],
      createdAt: now,
      updatedAt: now,
    });

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      this.queueOrderWritesAdmin(db, batch, order);
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      this.queueOrderWritesClient(db, batch, order);
      await batch.commit();
    }

    return order;
  }

  async updateOrderStage(input: UpdateStageInput): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const stageDef = getStageDefinition(input.nextStage, order.fulfillmentMethod);
    const isSteppingBack =
      (STAGE_INDEX_MAP[input.nextStage] ?? 0) <
      (STAGE_INDEX_MAP[order.currentStage] ?? 0);
    const now = new Date().toISOString();

    if (input.nextStage === 'ORDER_CREATED' && order.localPickup?.devicePickedUp) {
      order.localPickup = stripUndefined({
        ...order.localPickup,
        devicePickedUp: false,
        devicePickedUpAt: undefined,
        devicePickedUpById: undefined,
        devicePickedUpByName: undefined,
      });
    }
    if (input.nextStage === 'ORDER_CREATED' && order.upsDispatch) {
      order.upsDispatch = undefined;
    }

    const event = stripUndefined({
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
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db.collection('quotes').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        db.collection('diagnostics').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.diagnostic,
        })
      );
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'quotes', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        doc(db, 'diagnostics', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.diagnostic,
        })
      );
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async updateOrderWarranty(input: UpdateOrderWarrantyInput): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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

    order.warranty = stripUndefined({
      warrantyCode: existingWarranty.warrantyCode,
      durationDays,
      startsAt,
      expiresAt,
      terms: input.terms?.trim() || existingWarranty.terms || DEFAULT_WARRANTY_TERMS,
      voided: input.voided !== undefined ? input.voided : Boolean(existingWarranty.voided),
      updatedBy: input.actorName,
      updatedAt: now,
    });

    const existingReceipt = resolveOrderReceipt(order);
    const nextRepairCost =
      typeof input.amountUsd === 'number' && input.amountUsd > 0
        ? Math.round(input.amountUsd * 100) / 100
        : existingReceipt.repairCostUsd;
    const recalculated = calculateOrderPaymentBreakdown(order, {
      repairCostUsd: nextRepairCost,
    });
    const nextPaymentStatus = input.paymentStatus ?? existingReceipt.status;

    order.paymentReceipt = stripUndefined({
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
    });

    if (typeof input.amountUsd === 'number' && input.amountUsd > 0) {
      order.quote.finalPriceUsd = recalculated.repairCostUsd;
    }

    order.updatedAt = now;
    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(db.collection('barcodeIndex').doc(order.warranty.warrantyCode), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        warrantyCode: order.warranty.warrantyCode,
        kind: 'WARRANTY',
      });
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(doc(db, 'barcodeIndex', order.warranty.warrantyCode), {
        barcodeId: order.barcodeId,
        orderNumber: order.orderNumber,
        warrantyCode: order.warranty.warrantyCode,
        kind: 'WARRANTY',
      });
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async updateOrderMaintenance(
    input: UpdateOrderMaintenanceInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const now = new Date().toISOString();
    const prev = order.maintenanceAlert;
    const normalizedDate = extractDateOnly(input.scheduledFor) || extractDateOnly(now);
    const intervalDays = Math.max(0, Math.min(1095, Math.round(input.intervalDays)));

    if (!input.enabled) {
      order.maintenanceAlert = stripUndefined({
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
      });
    } else if (input.markCompleted) {
      order.maintenanceAlert = stripUndefined({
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
      });
    } else {
      const dateChanged = prev?.scheduledFor !== normalizedDate;
      const shouldReset = Boolean(input.resetNotification || dateChanged || prev?.completedAt);
      const originalIntervalDays = order.parentOrderNumber
        ? (prev?.originalIntervalDays ?? intervalDays)
        : intervalDays;
      order.maintenanceAlert = stripUndefined({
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
      });
    }

    order.updatedAt = now;
    const note = !input.enabled
      ? `Aviso de mantenimiento general desactivado por ${input.actorName}.`
      : input.markCompleted
        ? `Mantenimiento general marcado como completado por ${input.actorName}.`
        : `Aviso de mantenimiento general activado para el ${normalizedDate} (${intervalDays} días) por ${input.actorName}.`;

    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async setOrderRecurringMaintenance(
    input: SetOrderRecurringMaintenanceInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || !order.maintenanceAlert) return null;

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

      order.maintenanceAlert = stripUndefined({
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
      });
    } else {
      order.maintenanceAlert = stripUndefined({
        ...prev,
        originalIntervalDays,
        recurringEnabled: false,
        updatedAt: now,
      });
    }

    order.updatedAt = now;
    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async spawnRecurringMaintenanceOrder(
    input: SpawnRecurringMaintenanceOrderInput
  ): Promise<RepairOrder | null> {
    await this.ensureSeeded();
    const sourceOrder = await this.findOrderByKey(input.sourceOrderKey);
    if (!sourceOrder) return null;

    if (sourceOrder.maintenanceAlert?.spawnedOrderNumber && !input.appointmentId) {
      const existingSpawn = await this.findOrderByKey(
        sourceOrder.maintenanceAlert.spawnedOrderNumber
      );
      if (existingSpawn) return existingSpawn;
    }

    let orderNumber = generateOrderNumber();
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const existing = await this.findOrderByKey(orderNumber);
      if (!existing) break;
      orderNumber = generateOrderNumber();
    }

    const now = new Date().toISOString();
    const workshopAddress = await this.getWorkshopAddress();
    const rawNewOrder = buildRecurringMaintenanceOrder({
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
    const newOrder = stripUndefined(rawNewOrder);

    if (sourceOrder.maintenanceAlert) {
      sourceOrder.maintenanceAlert = stripUndefined({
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
      });
    }
    sourceOrder.updatedAt = now;
    const parentEvent = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: sourceOrder.orderNumber,
      barcodeId: sourceOrder.barcodeId,
      stage: sourceOrder.currentStage,
      note: `Nueva orden recurrente de mantenimiento ${newOrder.orderNumber} enviada a la cola global del taller.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'SYSTEM' as const,
      createdAt: now,
    });
    sourceOrder.statusHistory.push(parentEvent);
    const cleanSourceOrder = stripUndefined(sourceOrder);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      this.queueOrderWritesAdmin(db, batch, newOrder);
      batch.set(db.collection('orders').doc(cleanSourceOrder.orderNumber), cleanSourceOrder);
      batch.set(
        db
          .collection('orders')
          .doc(cleanSourceOrder.orderNumber)
          .collection('statusHistory')
          .doc(parentEvent.id),
        parentEvent
      );
      if (input.appointmentId) {
        batch.set(
          db.collection('maintenanceAppointments').doc(input.appointmentId),
          { generatedOrderNumber: newOrder.orderNumber, updatedAt: now },
          { merge: true }
        );
      }
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      this.queueOrderWritesClient(db, batch, newOrder);
      batch.set(doc(db, 'orders', cleanSourceOrder.orderNumber), cleanSourceOrder);
      batch.set(
        doc(db, 'orders', cleanSourceOrder.orderNumber, 'statusHistory', parentEvent.id),
        parentEvent
      );
      if (input.appointmentId) {
        batch.set(
          doc(db, 'maintenanceAppointments', input.appointmentId),
          { generatedOrderNumber: newOrder.orderNumber, updatedAt: now },
          { merge: true }
        );
      }
      await batch.commit();
    }

    return newOrder;
  }

  async recordMaintenanceEmailDispatch(
    input: RecordMaintenanceEmailInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || !order.maintenanceAlert?.enabled) return null;

    const now = new Date().toISOString();
    order.maintenanceAlert = stripUndefined({
      ...order.maintenanceAlert,
      emailSentAt: input.error ? order.maintenanceAlert.emailSentAt : now,
      emailSentCount: input.error
        ? order.maintenanceAlert.emailSentCount || 0
        : (order.maintenanceAlert.emailSentCount || 0) + 1,
      lastEmailFrom: input.fromEmail,
      lastEmailMode: input.mode,
      lastEmailError: input.error || undefined,
      updatedAt: now,
    });
    order.updatedAt = now;

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }
    return cleanOrder;
  }

  async confirmOrderDelivery(
    input: ConfirmOrderDeliveryInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const now = new Date().toISOString();
    const prev = order.deliveryConfirmation;
    const workshopAddress = await this.getWorkshopAddress();

    order.currentStage = 'READY_OR_SHIPPED';

    // 1. Cálculo oficial: costo del arreglo + costo de viaje + taxes (7%)
    const breakdown = calculateOrderPaymentBreakdown(order, {
      repairCostUsd: input.repairCostUsd,
      travelFeeUsd: input.travelFeeUsd,
      taxRate: input.taxRate ?? SALES_TAX_RATE,
    });
    order.quote = stripUndefined({
      ...order.quote,
      finalPriceUsd: breakdown.repairCostUsd,
    });
    if (order.fulfillmentMethod === 'LOCAL_PICKUP' && order.localPickup) {
      order.localPickup = stripUndefined({
        ...order.localPickup,
        feeUsd: breakdown.travelFeeUsd,
      });
    }

    // 2. Garantía activada al entregar
    const currentWarranty = resolveOrderWarranty(order);
    const durationDays =
      typeof input.warrantyDays === 'number' && Number.isFinite(input.warrantyDays)
        ? Math.max(0, Math.round(input.warrantyDays))
        : currentWarranty.durationDays;
    const startsAt = currentWarranty.startsAt || now;
    const expiresAt =
      durationDays > 0 ? addDaysIso(startsAt, durationDays) : undefined;
    order.warranty = stripUndefined({
      ...currentWarranty,
      durationDays,
      startsAt,
      expiresAt,
      updatedBy: input.actorName,
      updatedAt: now,
    });

    // 3. Recibo oficial pagado y firmado (versión digital en base de datos)
    const receiptNumber =
      order.paymentReceipt?.receiptNumber || generateReceiptNumber(order.orderNumber);
    const paymentMethod =
      input.paymentMethod?.trim() ||
      order.paymentReceipt?.paymentMethod ||
      'Efectivo en Entrega';
    const clientSignedName =
      input.clientSignedName?.trim() || order.customerName;

    order.paymentReceipt = stripUndefined({
      receiptNumber,
      repairCostUsd: breakdown.repairCostUsd,
      travelFeeUsd: breakdown.travelFeeUsd,
      subtotalUsd: breakdown.subtotalUsd,
      taxRate: breakdown.taxRate,
      taxAmountUsd: breakdown.taxAmountUsd,
      amountUsd: breakdown.totalUsd,
      status: 'PAID' as const,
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
    });

    const digitalReceipt: DigitalReceiptRecord = stripUndefined({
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
    });

    order.deliveryConfirmation = stripUndefined({
      ...prev,
      confirmed: true,
      confirmedAt: prev?.confirmedAt || now,
      confirmedById: prev?.confirmedById || input.actorId,
      confirmedByName: prev?.confirmedByName || input.actorName,
      confirmedByRole: prev?.confirmedByRole || input.actorRole,
    });

    // Al completar Entrega / Pago pasa automáticamente a Archivadas (sale de la cola activa,
    // permanece consultable por código de barras / número y siempre en el historial del cliente).
    order.archived = true;
    order.archivedAt = order.archivedAt || now;
    order.archivedById = order.archivedById || input.actorId;
    order.archivedByName = order.archivedByName || input.actorName;
    order.updatedAt = now;

    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: 'READY_OR_SHIPPED' as const,
      note: `Entrega y pago completados por ${input.actorName}. Recibo digital ${receiptNumber} guardado ($${formatUsd(breakdown.totalUsd)} USD).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(db.collection('digitalReceipts').doc(receiptNumber), digitalReceipt);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(doc(db, 'digitalReceipts', receiptNumber), digitalReceipt);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }
    return cleanOrder;
  }

  async listMaintenanceAppointments(filter?: {
    userId?: string;
    orderNumber?: string;
  }): Promise<MaintenanceAppointment[]> {
    await this.ensureSeeded();
    let results: MaintenanceAppointment[] = [];
    if (hasAdminCredentials()) {
      let q: AdminQuery = getAdminDb().collection('maintenanceAppointments');
      if (filter?.userId) q = q.where('userId', '==', filter.userId);
      if (filter?.orderNumber) q = q.where('orderNumber', '==', filter.orderNumber);
      const snap = await q.get();
      results = snap.docs.map((d) => d.data() as MaintenanceAppointment);
    } else {
      const db = getWebFirestoreDb();
      const constraints = [];
      if (filter?.userId) constraints.push(where('userId', '==', filter.userId));
      if (filter?.orderNumber) {
        constraints.push(where('orderNumber', '==', filter.orderNumber));
      }
      const snap = await getDocs(
        constraints.length
          ? fsQuery(collection(db, 'maintenanceAppointments'), ...constraints)
          : collection(db, 'maintenanceAppointments')
      );
      results = snap.docs.map((d) => d.data() as MaintenanceAppointment);
    }

    return results.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async createMaintenanceAppointment(
    input: CreateMaintenanceAppointmentInput
  ): Promise<MaintenanceAppointment> {
    await this.ensureSeeded();
    const now = new Date().toISOString();
    const appointment: MaintenanceAppointment = stripUndefined({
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
    });

    const order = await this.findOrderByKey(input.orderNumber);
    if (order) {
      if (order.maintenanceAlert?.enabled) {
        order.maintenanceAlert = stripUndefined({
          ...order.maintenanceAlert,
          appointmentId: appointment.id,
          updatedAt: now,
        });
      }
      order.updatedAt = now;
      order.statusHistory.push(
        stripUndefined({
          id: `evt_${crypto.randomBytes(6).toString('hex')}`,
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          stage: order.currentStage,
          note: `Cliente agendó cita de mantenimiento general para el ${appointment.preferredDate} (${appointment.preferredTimeSlot}).`,
          actorId: input.userId,
          actorName: appointment.customerName,
          actorRole: 'CLIENT' as const,
          scannedVia: 'MANUAL' as const,
          createdAt: now,
        })
      );
    }

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(
        db.collection('maintenanceAppointments').doc(appointment.id),
        appointment
      );
      if (order) {
        batch.set(db.collection('orders').doc(order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'maintenanceAppointments', appointment.id), appointment);
      if (order) {
        batch.set(doc(db, 'orders', order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    }

    return appointment;
  }

  async updateMaintenanceAppointmentStatus(input: {
    id: string;
    status: MaintenanceAppointmentStatus;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<MaintenanceAppointment | null> {
    await this.ensureSeeded();
    let existing: MaintenanceAppointment | null = null;
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('maintenanceAppointments')
        .doc(input.id)
        .get();
      if (snap.exists) existing = snap.data() as MaintenanceAppointment;
    } else {
      const snap = await getDoc(
        doc(getWebFirestoreDb(), 'maintenanceAppointments', input.id)
      );
      if (snap.exists()) existing = snap.data() as MaintenanceAppointment;
    }
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: MaintenanceAppointment = stripUndefined({
      ...existing,
      status: input.status,
      updatedAt: now,
    });

    const order = await this.findOrderByKey(existing.orderNumber);
    if (order && order.maintenanceAlert?.enabled) {
      if (input.status === 'COMPLETED') {
        order.maintenanceAlert = stripUndefined({
          ...order.maintenanceAlert,
          completedAt: now,
          completedByName: input.actorName,
          updatedAt: now,
        });
      } else if (
        input.status === 'CANCELLED' &&
        order.maintenanceAlert.appointmentId === existing.id
      ) {
        order.maintenanceAlert = stripUndefined({
          ...order.maintenanceAlert,
          appointmentId: undefined,
          updatedAt: now,
        });
      }
      order.updatedAt = now;
    }

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('maintenanceAppointments').doc(updated.id), updated);
      if (order) {
        batch.set(db.collection('orders').doc(order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'maintenanceAppointments', updated.id), updated);
      if (order) {
        batch.set(doc(db, 'orders', order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    }

    return updated;
  }

  async deleteMaintenanceAppointment(id: string): Promise<boolean> {
    await this.ensureSeeded();
    let existing: MaintenanceAppointment | null = null;
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('maintenanceAppointments')
        .doc(id)
        .get();
      if (snap.exists) existing = snap.data() as MaintenanceAppointment;
    } else {
      const snap = await getDoc(
        doc(getWebFirestoreDb(), 'maintenanceAppointments', id)
      );
      if (snap.exists()) existing = snap.data() as MaintenanceAppointment;
    }
    if (!existing) return false;

    const order = await this.findOrderByKey(existing.orderNumber);
    const shouldUnlinkOrder = Boolean(
      order && order.maintenanceAlert?.appointmentId === id
    );
    if (shouldUnlinkOrder && order?.maintenanceAlert) {
      order.maintenanceAlert = stripUndefined({
        ...order.maintenanceAlert,
        appointmentId: undefined,
        updatedAt: new Date().toISOString(),
      });
    }

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.delete(db.collection('maintenanceAppointments').doc(id));
      if (shouldUnlinkOrder && order) {
        batch.set(db.collection('orders').doc(order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.delete(doc(db, 'maintenanceAppointments', id));
      if (shouldUnlinkOrder && order) {
        batch.set(doc(db, 'orders', order.orderNumber), stripUndefined(order));
      }
      await batch.commit();
    }

    return true;
  }

  async updateOrderDetails(
    input: UpdateOrderDetailsInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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
    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `Datos de la orden modificados con autorización de PIN Admin Máster (${input.actorName}).`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db.collection('quotes').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        db.collection('diagnostics').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.diagnostic,
        })
      );
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'quotes', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        doc(db, 'diagnostics', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.diagnostic,
        })
      );
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async setOrderArchived(input: {
    orderKey: string;
    archived: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });
    order.statusHistory.push(event);

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async deleteOrderPermanently(orderKey: string): Promise<boolean> {
    const order = await this.findOrderByKey(orderKey);
    if (!order) return false;

    const linkedAppointments = await this.listMaintenanceAppointments({
      orderNumber: order.orderNumber,
    });

    const barcodeKeys = [
      order.barcodeId,
      order.warranty?.warrantyCode,
      order.shippingLabel?.upsTrackingNumber,
    ].filter((k): k is string => Boolean(k));

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const historySnap = await db
        .collection('orders')
        .doc(order.orderNumber)
        .collection('statusHistory')
        .get();
      const batch = db.batch();
      batch.delete(db.collection('orders').doc(order.orderNumber));
      batch.delete(db.collection('quotes').doc(order.orderNumber));
      batch.delete(db.collection('diagnostics').doc(order.orderNumber));
      batch.delete(db.collection('shippingLabels').doc(order.orderNumber));
      for (const bk of barcodeKeys) {
        batch.delete(db.collection('barcodeIndex').doc(bk));
      }
      for (const h of historySnap.docs) {
        batch.delete(h.ref);
      }
      for (const apt of linkedAppointments) {
        batch.delete(db.collection('maintenanceAppointments').doc(apt.id));
      }
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const historySnap = await getDocs(
        collection(db, 'orders', order.orderNumber, 'statusHistory')
      );
      const batch = writeBatch(db);
      batch.delete(doc(db, 'orders', order.orderNumber));
      batch.delete(doc(db, 'quotes', order.orderNumber));
      batch.delete(doc(db, 'diagnostics', order.orderNumber));
      batch.delete(doc(db, 'shippingLabels', order.orderNumber));
      for (const bk of barcodeKeys) {
        batch.delete(doc(db, 'barcodeIndex', bk));
      }
      for (const h of historySnap.docs) {
        batch.delete(h.ref);
      }
      for (const apt of linkedAppointments) {
        batch.delete(doc(db, 'maintenanceAppointments', apt.id));
      }
      await batch.commit();
    }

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
    const located = await this.findOrderByKey(input.orderKey);
    if (!located) return { order: null };

    const now = new Date().toISOString();

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const orderRef = db.collection('orders').doc(located.orderNumber);

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) return { order: null };
        const order = snap.data() as RepairOrder;

        if (
          input.onlyIfAvailable &&
          order.assignedTechnicianId &&
          order.assignedTechnicianId !== input.technicianId
        ) {
          return { order, alreadyClaimed: true };
        }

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

        const cleanOrder = stripUndefined(order);
        tx.set(orderRef, cleanOrder);
        return { order: cleanOrder };
      });
    }

    const order = located;
    if (
      input.onlyIfAvailable &&
      order.assignedTechnicianId &&
      order.assignedTechnicianId !== input.technicianId
    ) {
      return { order, alreadyClaimed: true };
    }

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

    const cleanOrder = stripUndefined(order);
    const db = getWebFirestoreDb();
    await setDoc(doc(db, 'orders', order.orderNumber), cleanOrder);

    return { order: cleanOrder };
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
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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
      // Desde el momento en que el cliente acepta el precio del diagnóstico, avanza a Etapa 2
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

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db.collection('quotes').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'quotes', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async submitTechnicalEvaluation(
    input: SubmitTechnicalEvaluationInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const now = new Date().toISOString();
    const cleanedParts = input.requiredParts
      .map((p) => p.trim())
      .filter(Boolean);
    const cleanedSteps = input.repairPlan
      .map((s) => ({ title: s.title.trim(), detail: s.detail.trim() }))
      .filter((s) => s.title.length > 0);
    const roundedFinal = Math.max(1, Math.round(input.finalPriceUsd * 100) / 100);

    order.diagnostic = stripUndefined({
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
    });

    order.quote = stripUndefined({
      ...order.quote,
      minPriceUsd: roundedFinal,
      maxPriceUsd: roundedFinal,
      finalPriceUsd: roundedFinal,
      estimatedDays: input.estimatedDays.trim(),
      status: 'AWAITING_CLIENT',
      approvedAt: undefined,
    });

    const receipt = resolveOrderReceipt(order);
    order.paymentReceipt = stripUndefined({
      ...receipt,
      amountUsd: roundedFinal,
    });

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

    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `Evaluación técnica aprobada por ${input.actorName} (${cleanedSteps.length} pasos · Precio final: $${roundedFinal} USD). Esperando respuesta del cliente.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db.collection('quotes').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'quotes', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async confirmOrderFulfillment(
    input: ConfirmOrderFulfillmentInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const now = new Date().toISOString();
    const workshopAddress = await this.getWorkshopAddress();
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
      order.localPickup = stripUndefined({
        pickupAddress: stripUndefined({
          streetAddress: input.localPickup.pickupAddress.streetAddress.trim(),
          city: input.localPickup.pickupAddress.city.trim(),
          state: input.localPickup.pickupAddress.state.trim().toUpperCase(),
          zipCode: input.localPickup.pickupAddress.zipCode.trim(),
          referenceNotes:
            input.localPickup.pickupAddress.referenceNotes?.trim() || undefined,
        }),
        deliveryAddress: stripUndefined({
          streetAddress: input.localPickup.deliveryAddress.streetAddress.trim(),
          city: input.localPickup.deliveryAddress.city.trim(),
          state: input.localPickup.deliveryAddress.state.trim().toUpperCase(),
          zipCode: input.localPickup.deliveryAddress.zipCode.trim(),
          referenceNotes:
            input.localPickup.deliveryAddress.referenceNotes?.trim() || undefined,
        }),
        sameAddress: Boolean(input.localPickup.sameAddress),
        technicianAccepted: false,
        clientAccepted: false,
        status: 'AWAITING_TECH_QUOTE' as const,
      });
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
      // Para Retiro/Entrega Local, todo el proceso de recogida y acuerdo de tarifa ocurre en Etapa 2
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
        order.paymentReceipt = stripUndefined({
          ...receipt,
          repairCostUsd: recalculated.repairCostUsd,
          travelFeeUsd: recalculated.travelFeeUsd,
          subtotalUsd: recalculated.subtotalUsd,
          taxRate: recalculated.taxRate,
          taxAmountUsd: recalculated.taxAmountUsd,
          amountUsd: recalculated.totalUsd,
        });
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
        order.paymentReceipt = stripUndefined({
          ...receipt,
          repairCostUsd: recalculated.repairCostUsd,
          travelFeeUsd: recalculated.travelFeeUsd,
          subtotalUsd: recalculated.subtotalUsd,
          taxRate: recalculated.taxRate,
          taxAmountUsd: recalculated.taxAmountUsd,
          amountUsd: recalculated.totalUsd,
        });
      }
    }
    order.updatedAt = now;

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db.collection('quotes').doc(order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      if (cleanOrder.shippingLabel) {
        batch.set(
          db.collection('shippingLabels').doc(order.orderNumber),
          cleanOrder.shippingLabel
        );
        batch.set(
          db.collection('barcodeIndex').doc(cleanOrder.shippingLabel.upsTrackingNumber),
          { orderNumber: order.orderNumber }
        );
      } else {
        batch.delete(db.collection('shippingLabels').doc(order.orderNumber));
      }
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'quotes', order.orderNumber),
        stripUndefined({
          orderNumber: order.orderNumber,
          barcodeId: order.barcodeId,
          ...order.quote,
        })
      );
      if (cleanOrder.shippingLabel) {
        batch.set(
          doc(db, 'shippingLabels', order.orderNumber),
          cleanOrder.shippingLabel
        );
        batch.set(
          doc(db, 'barcodeIndex', cleanOrder.shippingLabel.upsTrackingNumber),
          { orderNumber: order.orderNumber }
        );
      } else {
        batch.delete(doc(db, 'shippingLabels', order.orderNumber));
      }
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async setLocalPickupTechnicianQuote(
    input: LocalPickupTechnicianQuoteInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || !order.localPickup) return null;

    const now = new Date().toISOString();
    const roundedFee = Math.max(0, Math.round(input.feeUsd * 100) / 100);

    order.localPickup = stripUndefined({
      ...order.localPickup,
      feeUsd: roundedFee,
      technicianNotes: input.technicianNotes?.trim() || undefined,
      technicianAccepted: true,
      technicianAcceptedAt: now,
      technicianAcceptedById: input.actorId,
      technicianAcceptedByName: input.actorName,
      clientAccepted: false,
      clientAcceptedAt: undefined,
      status: 'AWAITING_CLIENT_ACCEPTANCE' as const,
    });
    order.evaluationStatus = 'CLIENT_ACCEPTED';
    if (order.currentStage === 'ORDER_CREATED') {
      order.currentStage = 'IN_TRANSIT_RECEIVED';
    }
    order.updatedAt = now;

    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: `${input.actorName} estableció y aceptó la tarifa de Recogida y Entrega Local ($${roundedFee} USD). Esperando aceptación del cliente.`,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async respondToLocalPickupQuote(
    input: LocalPickupClientDecisionInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || !order.localPickup) return null;

    const now = new Date().toISOString();

    if (input.decision === 'ACCEPT') {
      if (!order.localPickup.technicianAccepted) {
        return null;
      }
      const fee = order.localPickup.feeUsd ?? 0;
      const baseRepair = order.quote.finalPriceUsd ?? order.quote.minPriceUsd ?? 0;

      order.localPickup = stripUndefined({
        ...order.localPickup,
        clientAccepted: true,
        clientAcceptedAt: now,
        devicePickedUp: false,
        devicePickedUpAt: undefined,
        status: 'MUTUALLY_ACCEPTED' as const,
      });
      order.evaluationStatus = 'FULFILLMENT_CONFIRMED';
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }

      const receipt = resolveOrderReceipt(order);
      const recalculated = calculateOrderPaymentBreakdown(order, {
        repairCostUsd: baseRepair,
        travelFeeUsd: fee,
      });
      order.paymentReceipt = stripUndefined({
        ...receipt,
        repairCostUsd: recalculated.repairCostUsd,
        travelFeeUsd: recalculated.travelFeeUsd,
        subtotalUsd: recalculated.subtotalUsd,
        taxRate: recalculated.taxRate,
        taxAmountUsd: recalculated.taxAmountUsd,
        amountUsd: recalculated.totalUsd,
      });
    } else {
      order.localPickup = stripUndefined({
        ...order.localPickup,
        clientAccepted: false,
        clientAcceptedAt: undefined,
        status: 'DECLINED' as const,
      });
      order.evaluationStatus = 'CLIENT_ACCEPTED';
    }

    order.updatedAt = now;

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async markLocalPickupDeviceCollected(
    input: LocalPickupDeviceCollectedInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || order.fulfillmentMethod !== 'LOCAL_PICKUP' || !order.localPickup) {
      return null;
    }

    const now = new Date().toISOString();
    const collected = input.collected !== false;
    order.localPickup = stripUndefined({
      ...order.localPickup,
      devicePickedUp: collected,
      devicePickedUpAt: collected ? now : undefined,
      devicePickedUpById: collected ? input.actorId : undefined,
      devicePickedUpByName: collected ? input.actorName : undefined,
    });
    if (order.currentStage === 'ORDER_CREATED') {
      order.currentStage = 'IN_TRANSIT_RECEIVED';
    }
    order.updatedAt = now;

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async submitUpsTrackingNumber(
    input: SubmitUpsTrackingInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order || order.fulfillmentMethod !== 'UPS_SHIPPING') {
      return null;
    }

    const now = new Date().toISOString();
    const cleaned = input.trackingNumber
      ? input.trackingNumber.trim().toUpperCase().replace(/\s+/g, '')
      : null;

    if (cleaned) {
      order.upsDispatch = stripUndefined({
        trackingNumber: cleaned,
        dispatchedAt: now,
        dispatchedById: input.actorId,
        dispatchedByName: input.actorName,
      });
      if (order.shippingLabel) {
        order.shippingLabel = stripUndefined({
          ...order.shippingLabel,
          upsTrackingNumber: cleaned,
        });
      }
      if (order.currentStage === 'ORDER_CREATED') {
        order.currentStage = 'IN_TRANSIT_RECEIVED';
      }
    } else {
      order.upsDispatch = undefined;
    }
    order.updatedAt = now;

    const event = stripUndefined({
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
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      if (cleanOrder.shippingLabel) {
        batch.set(
          db.collection('shippingLabels').doc(order.orderNumber),
          cleanOrder.shippingLabel
        );
      }
      if (cleaned) {
        batch.set(db.collection('barcodeIndex').doc(cleaned), {
          orderNumber: order.orderNumber,
        });
      }
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      if (cleanOrder.shippingLabel) {
        batch.set(
          doc(db, 'shippingLabels', order.orderNumber),
          cleanOrder.shippingLabel
        );
      }
      if (cleaned) {
        batch.set(doc(db, 'barcodeIndex', cleaned), {
          orderNumber: order.orderNumber,
        });
      }
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async addOrderHistoryComment(
    input: AddOrderHistoryCommentInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

    const trimmed = input.comment.trim();
    if (!trimmed) return order;

    const now = new Date().toISOString();
    const event = stripUndefined({
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      orderNumber: order.orderNumber,
      barcodeId: order.barcodeId,
      stage: order.currentStage,
      note: trimmed,
      isExtraComment: true,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      scannedVia: 'MANUAL' as const,
      createdAt: now,
    });

    order.updatedAt = now;
    order.statusHistory.push(event);
    const cleanOrder = stripUndefined(order);

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const batch = db.batch();
      batch.set(db.collection('orders').doc(order.orderNumber), cleanOrder);
      batch.set(
        db
          .collection('orders')
          .doc(order.orderNumber)
          .collection('statusHistory')
          .doc(event.id),
        event
      );
      await batch.commit();
    } else {
      const db = getWebFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.orderNumber), cleanOrder);
      batch.set(
        doc(db, 'orders', order.orderNumber, 'statusHistory', event.id),
        event
      );
      await batch.commit();
    }

    return cleanOrder;
  }

  async updateOrderRepairPhotos(
    input: UpdateRepairPhotosInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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
      current.beforePhoto || current.afterPhoto
        ? stripUndefined(current)
        : undefined;
    order.updatedAt = now;

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      await db.collection('orders').doc(order.orderNumber).set(cleanOrder);
    } else {
      const db = getWebFirestoreDb();
      await setDoc(doc(db, 'orders', order.orderNumber), cleanOrder);
    }

    return cleanOrder;
  }

  async updateOrderFinalRepairSummary(
    input: UpdateFinalRepairSummaryInput
  ): Promise<RepairOrder | null> {
    const order = await this.findOrderByKey(input.orderKey);
    if (!order) return null;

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

    const cleanOrder = stripUndefined(order);
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      await db.collection('orders').doc(order.orderNumber).set(cleanOrder);
    } else {
      const db = getWebFirestoreDb();
      await setDoc(doc(db, 'orders', order.orderNumber), cleanOrder);
    }
    return cleanOrder;
  }

  async getWebPushVapidConfig(): Promise<WebPushVapidConfig | null> {
    await this.ensureSeeded();
    if (hasAdminCredentials()) {
      const snap = await getAdminDb()
        .collection('securityConfig')
        .doc('webPushVapid')
        .get();
      if (!snap.exists) return null;
      const data = snap.data() as Partial<WebPushVapidConfig>;
      if (!data.publicKey || !data.privateKeyEncrypted) return null;
      return {
        publicKey: data.publicKey,
        privateKeyEncrypted: data.privateKeyEncrypted,
        subject: data.subject || 'mailto:soporte@universsolder.com',
        createdAt: data.createdAt || new Date().toISOString(),
      };
    }

    const snap = await getDoc(doc(getWebFirestoreDb(), 'securityConfig', 'webPushVapid'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<WebPushVapidConfig>;
    if (!data.publicKey || !data.privateKeyEncrypted) return null;
    return {
      publicKey: data.publicKey,
      privateKeyEncrypted: data.privateKeyEncrypted,
      subject: data.subject || 'mailto:soporte@universsolder.com',
      createdAt: data.createdAt || new Date().toISOString(),
    };
  }

  async saveWebPushVapidConfig(config: WebPushVapidConfig): Promise<WebPushVapidConfig> {
    const clean = stripUndefined(config);
    if (hasAdminCredentials()) {
      await getAdminDb().collection('securityConfig').doc('webPushVapid').set(clean);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'securityConfig', 'webPushVapid'), clean);
    }
    return clean;
  }

  async savePushSubscription(
    input: SavePushSubscriptionInput
  ): Promise<WebPushSubscriptionRecord> {
    await this.ensureSeeded();
    const id = `sub_${crypto
      .createHash('sha256')
      .update(input.endpoint.trim())
      .digest('hex')
      .slice(0, 28)}`;
    const now = new Date().toISOString();
    const record: WebPushSubscriptionRecord = stripUndefined({
      id,
      userId: input.userId,
      role: input.role,
      userName: input.userName?.trim() || undefined,
      endpoint: input.endpoint.trim(),
      keys: {
        p256dh: input.keys.p256dh.trim(),
        auth: input.keys.auth.trim(),
      },
      userAgent: input.userAgent?.slice(0, 220) || undefined,
      createdAt: now,
      updatedAt: now,
    });

    if (hasAdminCredentials()) {
      await getAdminDb().collection('pushSubscriptions').doc(id).set(record);
    } else {
      await setDoc(doc(getWebFirestoreDb(), 'pushSubscriptions', id), record);
    }
    return record;
  }

  async deletePushSubscription(endpoint: string, userId?: string): Promise<boolean> {
    await this.ensureSeeded();
    const id = `sub_${crypto
      .createHash('sha256')
      .update(endpoint.trim())
      .digest('hex')
      .slice(0, 28)}`;

    if (hasAdminCredentials()) {
      const ref = getAdminDb().collection('pushSubscriptions').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return false;
      const existing = snap.data() as WebPushSubscriptionRecord;
      if (userId && existing.userId !== userId) return false;
      await ref.delete();
      return true;
    }

    const ref = doc(getWebFirestoreDb(), 'pushSubscriptions', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;
    const existing = snap.data() as WebPushSubscriptionRecord;
    if (userId && existing.userId !== userId) return false;
    await deleteDoc(ref);
    return true;
  }

  async listPushSubscriptions(filter?: {
    roles?: UserRole[];
    userId?: string;
  }): Promise<WebPushSubscriptionRecord[]> {
    await this.ensureSeeded();
    let list: WebPushSubscriptionRecord[] = [];
    if (hasAdminCredentials()) {
      const snap = await getAdminDb().collection('pushSubscriptions').get();
      list = snap.docs.map((d) => d.data() as WebPushSubscriptionRecord);
    } else {
      const snap = await getDocs(collection(getWebFirestoreDb(), 'pushSubscriptions'));
      list = snap.docs.map((d) => d.data() as WebPushSubscriptionRecord);
    }

    if (filter?.roles && filter.roles.length > 0) {
      list = list.filter((s) => filter.roles!.includes(s.role));
    }
    if (filter?.userId) {
      list = list.filter((s) => s.userId === filter.userId);
    }
    return list;
  }
}

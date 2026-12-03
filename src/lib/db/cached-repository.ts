import { isWarrantyKey, normalizeOrderKey } from '@/lib/order-key';
import type {
  CreateOrderPayload,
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
  RecordMaintenanceEmailInput,
  SavePushSubscriptionInput,
  SetOrderRecurringMaintenanceInput,
  SnapFixRepository,
  SpawnRecurringMaintenanceOrderInput,
  StoredUser,
  SubmitTechnicalEvaluationInput,
  SubmitUpsTrackingInput,
  UpdateFinalRepairSummaryInput,
  UpdateMarketingEmailInput,
  UpdateOrderDetailsInput,
  UpdateOrderMaintenanceInput,
  UpdateOrderWarrantyInput,
  UpdateRepairPhotosInput,
  UpdateStageInput,
  UpdateUserPatch,
} from './index';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const ORDERS_TTL_MS = IS_SERVERLESS ? 0 : 15_000;
const USERS_TTL_MS = IS_SERVERLESS ? 5_000 : 30_000;
const ADDRESS_TTL_MS = 300_000;
const FULFILLMENT_CONFIG_TTL_MS = IS_SERVERLESS ? 0 : 120_000;
const MARKETING_TTL_MS = 120_000;
const APPOINTMENTS_TTL_MS = IS_SERVERLESS ? 0 : 20_000;

interface OrdersCacheEntry {
  list: RepairOrder[];
  byKey: Map<string, RepairOrder>;
  expiresAt: number;
}

function buildOrdersIndex(orders: RepairOrder[]): Map<string, RepairOrder> {
  const map = new Map<string, RepairOrder>();
  for (const order of orders) {
    map.set(normalizeOrderKey(order.orderNumber), order);
    if (order.barcodeId) {
      map.set(normalizeOrderKey(order.barcodeId), order);
    }
    if (order.warranty?.warrantyCode) {
      map.set(normalizeOrderKey(order.warranty.warrantyCode), order);
    }
    if (order.shippingLabel?.upsTrackingNumber) {
      map.set(normalizeOrderKey(order.shippingLabel.upsTrackingNumber), order);
    }
    if (order.upsDispatch?.trackingNumber) {
      map.set(normalizeOrderKey(order.upsDispatch.trackingNumber), order);
    }
  }
  return map;
}

/**
 * Capa de caché write-through + coalescing en memoria (por instancia Node.js)
 * sobre el repositorio Firestore/Local:
 * - Evita lecturas duplicadas simultáneas (ej. 6 peticiones paralelas en /master-admin o /admin).
 * - Acelera `getCurrentSession()`, `/api/workshop-address`, `/api/orders` y `/api/orders/[key]` a <5ms.
 * - Actualiza o invalida la caché de forma inmediata (0ms) en cada escritura para que los cambios
 *   entre taller y cliente se reflejen al instante sin datos desactualizados.
 */
export class CachedRepository implements SnapFixRepository {
  private readonly inner: SnapFixRepository;

  private ordersCache: OrdersCacheEntry | null = null;
  private ordersInFlight: Promise<OrdersCacheEntry> | null = null;
  private singleOrderByKey = new Map<string, { value: RepairOrder; expiresAt: number }>();
  private singleOrderInFlight = new Map<string, Promise<RepairOrder | null>>();

  private usersById = new Map<string, { value: StoredUser | null; expiresAt: number }>();
  private usersByIdInFlight = new Map<string, Promise<StoredUser | null>>();
  private allUsersCache: { list: StoredUser[]; expiresAt: number } | null = null;
  private allUsersInFlight: Promise<StoredUser[]> | null = null;

  private workshopAddressCache: { value: WorkshopAddress; expiresAt: number } | null = null;
  private workshopAddressInFlight: Promise<WorkshopAddress> | null = null;

  private fulfillmentConfigCache: {
    value: FulfillmentMethodsConfig;
    expiresAt: number;
  } | null = null;
  private fulfillmentConfigInFlight: Promise<FulfillmentMethodsConfig> | null = null;

  private marketingConfigCache: { value: MarketingEmailConfig; expiresAt: number } | null = null;
  private marketingConfigInFlight: Promise<MarketingEmailConfig> | null = null;
  private webPushVapidCache: { value: WebPushVapidConfig | null; expiresAt: number } | null = null;

  private appointmentsCache: { list: MaintenanceAppointment[]; expiresAt: number } | null = null;
  private appointmentsInFlight: Promise<MaintenanceAppointment[]> | null = null;

  constructor(inner: SnapFixRepository) {
    this.inner = inner;
  }

  private async getOrdersSnapshot(forceRefresh = false): Promise<OrdersCacheEntry> {
    const now = Date.now();
    if (
      !forceRefresh &&
      ORDERS_TTL_MS > 0 &&
      this.ordersCache &&
      this.ordersCache.expiresAt > now
    ) {
      return this.ordersCache;
    }
    if (!forceRefresh && this.ordersInFlight) {
      return this.ordersInFlight;
    }

    const promise = this.inner
      .listOrders({ archivedMode: 'INCLUDE_ALL' })
      .then((list) => {
        const expiresAt = Date.now() + ORDERS_TTL_MS;
        const entry: OrdersCacheEntry = {
          list,
          byKey: buildOrdersIndex(list),
          expiresAt,
        };
        this.ordersCache = entry;
        this.singleOrderByKey.clear();
        for (const [k, order] of entry.byKey.entries()) {
          this.singleOrderByKey.set(k, { value: order, expiresAt });
        }
        return entry;
      })
      .finally(() => {
        this.ordersInFlight = null;
      });

    this.ordersInFlight = promise;
    return promise;
  }

  private indexSingleOrder(order: RepairOrder) {
    const expiresAt = Date.now() + ORDERS_TTL_MS;
    this.singleOrderByKey.set(normalizeOrderKey(order.orderNumber), {
      value: order,
      expiresAt,
    });
    if (order.barcodeId) {
      this.singleOrderByKey.set(normalizeOrderKey(order.barcodeId), {
        value: order,
        expiresAt,
      });
    }
    if (order.warranty?.warrantyCode) {
      this.singleOrderByKey.set(normalizeOrderKey(order.warranty.warrantyCode), {
        value: order,
        expiresAt,
      });
    }
    if (order.shippingLabel?.upsTrackingNumber) {
      this.singleOrderByKey.set(
        normalizeOrderKey(order.shippingLabel.upsTrackingNumber),
        { value: order, expiresAt }
      );
    }
    if (order.upsDispatch?.trackingNumber) {
      this.singleOrderByKey.set(
        normalizeOrderKey(order.upsDispatch.trackingNumber),
        { value: order, expiresAt }
      );
    }
  }

  private upsertOrderInCache(order: RepairOrder | null | undefined) {
    if (!order) return;
    this.indexSingleOrder(order);
    if (!this.ordersCache) return;
    const nextList = [
      order,
      ...this.ordersCache.list.filter((o) => o.orderNumber !== order.orderNumber),
    ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    this.ordersCache = {
      list: nextList,
      byKey: buildOrdersIndex(nextList),
      expiresAt: Date.now() + ORDERS_TTL_MS,
    };
  }

  private removeOrderFromCache(orderKey: string) {
    const key = normalizeOrderKey(orderKey);
    this.singleOrderByKey.clear();
    if (!this.ordersCache) return;
    const nextList = this.ordersCache.list.filter(
      (o) =>
        normalizeOrderKey(o.orderNumber) !== key &&
        normalizeOrderKey(o.barcodeId) !== key
    );
    const expiresAt = Date.now() + ORDERS_TTL_MS;
    const byKey = buildOrdersIndex(nextList);
    this.ordersCache = {
      list: nextList,
      byKey,
      expiresAt,
    };
    for (const [k, order] of byKey.entries()) {
      this.singleOrderByKey.set(k, { value: order, expiresAt });
    }
  }

  private invalidateOrdersCache() {
    this.ordersCache = null;
    this.singleOrderByKey.clear();
  }

  private invalidateUsersCache(userId?: string) {
    this.allUsersCache = null;
    if (userId) {
      this.usersById.delete(userId);
    } else {
      this.usersById.clear();
    }
  }

  private async getAllUsersCached(): Promise<StoredUser[]> {
    const now = Date.now();
    if (this.allUsersCache && this.allUsersCache.expiresAt > now) {
      return this.allUsersCache.list;
    }
    if (this.allUsersInFlight) {
      return this.allUsersInFlight;
    }

    const promise = this.inner
      .listUsersByRoles(['MASTER_ADMIN', 'TECHNICIAN', 'CLIENT', 'ADMIN'])
      .then((list) => {
        const expiresAt = Date.now() + USERS_TTL_MS;
        this.allUsersCache = { list, expiresAt };
        for (const u of list) {
          this.usersById.set(u.id, { value: u, expiresAt });
        }
        return list;
      })
      .finally(() => {
        this.allUsersInFlight = null;
      });

    this.allUsersInFlight = promise;
    return promise;
  }

  // ==================== USERS ====================

  async findUsersByEmail(email: string): Promise<StoredUser[]> {
    const target = email.trim().toLowerCase();
    if (!target) return [];
    const now = Date.now();
    if (this.allUsersCache && this.allUsersCache.expiresAt > now) {
      return this.allUsersCache.list.filter((u) => u.email.toLowerCase() === target);
    }
    return this.inner.findUsersByEmail(email);
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const matches = await this.findUsersByEmail(email);
    return matches[0] ?? null;
  }

  async findUserByEmailAndRole(email: string, role: UserRole): Promise<StoredUser | null> {
    const matches = await this.findUsersByEmail(email);
    return matches.find((u) => u.role === role) ?? null;
  }

  async findUserByFirebaseUidAndRole(
    firebaseUid: string,
    role: UserRole
  ): Promise<StoredUser | null> {
    const target = firebaseUid.trim();
    if (!target) return null;
    const now = Date.now();
    if (this.allUsersCache && this.allUsersCache.expiresAt > now) {
      return (
        this.allUsersCache.list.find(
          (u) => u.role === role && u.firebaseUid?.trim() === target
        ) ?? null
      );
    }
    return this.inner.findUserByFirebaseUidAndRole(firebaseUid, role);
  }

  async findUserByPhoneAndRole(
    phone: string,
    role: UserRole,
    excludeUserId?: string
  ): Promise<StoredUser | null> {
    return this.inner.findUserByPhoneAndRole(phone, role, excludeUserId);
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const now = Date.now();
    const cached = this.usersById.get(id);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const existing = this.usersByIdInFlight.get(id);
    if (existing) return existing;

    const promise = this.inner
      .findUserById(id)
      .then((user) => {
        this.usersById.set(id, { value: user, expiresAt: Date.now() + USERS_TTL_MS });
        return user;
      })
      .finally(() => {
        this.usersByIdInFlight.delete(id);
      });

    this.usersByIdInFlight.set(id, promise);
    return promise;
  }

  async listUsersByRoles(roles: UserRole[]): Promise<StoredUser[]> {
    const all = await this.getAllUsersCached();
    return all
      .filter((u) => roles.includes(u.role))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createUser(input: CreateUserInput): Promise<StoredUser> {
    const created = await this.inner.createUser(input);
    this.invalidateUsersCache(created.id);
    this.usersById.set(created.id, { value: created, expiresAt: Date.now() + USERS_TTL_MS });
    return created;
  }

  async updateUser(id: string, patch: UpdateUserPatch): Promise<StoredUser | null> {
    const updated = await this.inner.updateUser(id, patch);
    this.invalidateUsersCache(id);
    if (updated) {
      this.usersById.set(id, { value: updated, expiresAt: Date.now() + USERS_TTL_MS });
    }
    return updated;
  }

  async deleteUser(id: string): Promise<boolean> {
    const deleted = await this.inner.deleteUser(id);
    this.invalidateUsersCache(id);
    return deleted;
  }

  // ==================== CONFIG ====================

  getWorkshopTechPinHash(): Promise<string> {
    return this.inner.getWorkshopTechPinHash();
  }

  getWorkshopTechPinEncrypted(): Promise<string | null> {
    return this.inner.getWorkshopTechPinEncrypted();
  }

  setWorkshopTechPinHash(pinHash: string, pinEncrypted?: string): Promise<void> {
    return this.inner.setWorkshopTechPinHash(pinHash, pinEncrypted);
  }

  async getWorkshopAddress(): Promise<WorkshopAddress> {
    const now = Date.now();
    if (this.workshopAddressCache && this.workshopAddressCache.expiresAt > now) {
      return this.workshopAddressCache.value;
    }
    if (this.workshopAddressInFlight) {
      return this.workshopAddressInFlight;
    }
    const promise = this.inner
      .getWorkshopAddress()
      .then((address) => {
        this.workshopAddressCache = {
          value: address,
          expiresAt: Date.now() + ADDRESS_TTL_MS,
        };
        return address;
      })
      .finally(() => {
        this.workshopAddressInFlight = null;
      });
    this.workshopAddressInFlight = promise;
    return promise;
  }

  async setWorkshopAddress(address: WorkshopAddress): Promise<WorkshopAddress> {
    const saved = await this.inner.setWorkshopAddress(address);
    this.workshopAddressCache = {
      value: saved,
      expiresAt: Date.now() + ADDRESS_TTL_MS,
    };
    return saved;
  }

  async getFulfillmentMethodsConfig(): Promise<FulfillmentMethodsConfig> {
    const now = Date.now();
    if (
      FULFILLMENT_CONFIG_TTL_MS > 0 &&
      this.fulfillmentConfigCache &&
      this.fulfillmentConfigCache.expiresAt > now
    ) {
      return this.fulfillmentConfigCache.value;
    }
    if (this.fulfillmentConfigInFlight) {
      return this.fulfillmentConfigInFlight;
    }
    const promise = this.inner
      .getFulfillmentMethodsConfig()
      .then((config) => {
        this.fulfillmentConfigCache = {
          value: config,
          expiresAt: Date.now() + FULFILLMENT_CONFIG_TTL_MS,
        };
        return config;
      })
      .finally(() => {
        this.fulfillmentConfigInFlight = null;
      });
    this.fulfillmentConfigInFlight = promise;
    return promise;
  }

  async setFulfillmentMethodsConfig(
    config: FulfillmentMethodsConfig
  ): Promise<FulfillmentMethodsConfig> {
    const saved = await this.inner.setFulfillmentMethodsConfig(config);
    this.fulfillmentConfigCache = {
      value: saved,
      expiresAt: Date.now() + FULFILLMENT_CONFIG_TTL_MS,
    };
    return saved;
  }

  async getMarketingEmailConfig(): Promise<MarketingEmailConfig> {
    const now = Date.now();
    if (this.marketingConfigCache && this.marketingConfigCache.expiresAt > now) {
      return this.marketingConfigCache.value;
    }
    if (this.marketingConfigInFlight) {
      return this.marketingConfigInFlight;
    }
    const promise = this.inner
      .getMarketingEmailConfig()
      .then((config) => {
        this.marketingConfigCache = {
          value: config,
          expiresAt: Date.now() + MARKETING_TTL_MS,
        };
        return config;
      })
      .finally(() => {
        this.marketingConfigInFlight = null;
      });
    this.marketingConfigInFlight = promise;
    return promise;
  }

  async setMarketingEmailConfig(
    input: UpdateMarketingEmailInput
  ): Promise<MarketingEmailConfig> {
    const saved = await this.inner.setMarketingEmailConfig(input);
    this.marketingConfigCache = {
      value: saved,
      expiresAt: Date.now() + MARKETING_TTL_MS,
    };
    return saved;
  }

  async getWebPushVapidConfig(): Promise<WebPushVapidConfig | null> {
    const now = Date.now();
    if (this.webPushVapidCache && this.webPushVapidCache.expiresAt > now) {
      return this.webPushVapidCache.value;
    }
    const cfg = await this.inner.getWebPushVapidConfig();
    if (cfg) {
      this.webPushVapidCache = { value: cfg, expiresAt: Date.now() + 600_000 };
    }
    return cfg;
  }

  async saveWebPushVapidConfig(config: WebPushVapidConfig): Promise<WebPushVapidConfig> {
    const saved = await this.inner.saveWebPushVapidConfig(config);
    this.webPushVapidCache = { value: saved, expiresAt: Date.now() + 600_000 };
    return saved;
  }

  savePushSubscription(
    input: SavePushSubscriptionInput
  ): Promise<WebPushSubscriptionRecord> {
    return this.inner.savePushSubscription(input);
  }

  deletePushSubscription(endpoint: string, userId?: string): Promise<boolean> {
    return this.inner.deletePushSubscription(endpoint, userId);
  }

  listPushSubscriptions(filter?: {
    roles?: UserRole[];
    userId?: string;
  }): Promise<WebPushSubscriptionRecord[]> {
    return this.inner.listPushSubscriptions(filter);
  }

  // ==================== ORDERS ====================

  async listOrders(filter?: {
    userId?: string;
    customerEmail?: string;
    assignedTechnicianId?: string;
    visibleToTechnicianId?: string;
    stage?: OrderStage;
    search?: string;
    archivedMode?: 'EXCLUDE_ARCHIVED' | 'ONLY_ARCHIVED' | 'INCLUDE_ALL';
  }): Promise<RepairOrder[]> {
    const snapshot = await this.getOrdersSnapshot();
    let results = snapshot.list;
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

    if (filter?.stage) {
      results = results.filter((o) => o.currentStage === filter.stage);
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

    return [...results];
  }

  async findOrderByKey(orderKey: string): Promise<RepairOrder | null> {
    const key = normalizeOrderKey(orderKey);
    const now = Date.now();
    if (ORDERS_TTL_MS > 0 && this.ordersCache && this.ordersCache.expiresAt > now) {
      const hit = this.ordersCache.byKey.get(key);
      if (hit) return hit;
      if (isWarrantyKey(key)) {
        const fallback = this.ordersCache.byKey.get(key.replace(/^WAR-/, 'SFX-'));
        if (fallback) return fallback;
      }
    }

    if (ORDERS_TTL_MS > 0) {
      const singleHit = this.singleOrderByKey.get(key);
      if (singleHit && singleHit.expiresAt > now) {
        return singleHit.value;
      }
      if (isWarrantyKey(key)) {
        const fallbackSingle = this.singleOrderByKey.get(key.replace(/^WAR-/, 'SFX-'));
        if (fallbackSingle && fallbackSingle.expiresAt > now) {
          return fallbackSingle.value;
        }
      }
    }

    const existing = this.singleOrderInFlight.get(key);
    if (existing) return existing;

    const promise = this.inner
      .findOrderByKey(orderKey)
      .then((found) => {
        if (found) {
          this.upsertOrderInCache(found);
          this.singleOrderByKey.set(key, {
            value: found,
            expiresAt: Date.now() + ORDERS_TTL_MS,
          });
        }
        return found;
      })
      .finally(() => {
        this.singleOrderInFlight.delete(key);
      });

    this.singleOrderInFlight.set(key, promise);
    return promise;
  }

  async createOrder(input: {
    userId: string;
    payload: CreateOrderPayload;
  }): Promise<RepairOrder> {
    const created = await this.inner.createOrder(input);
    this.upsertOrderInCache(created);
    return created;
  }

  async updateOrderStage(input: UpdateStageInput): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderStage(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async addOrderHistoryComment(
    input: AddOrderHistoryCommentInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.addOrderHistoryComment(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async updateOrderDetails(input: UpdateOrderDetailsInput): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderDetails(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async submitTechnicalEvaluation(
    input: SubmitTechnicalEvaluationInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.submitTechnicalEvaluation(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async confirmOrderFulfillment(
    input: ConfirmOrderFulfillmentInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.confirmOrderFulfillment(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async setLocalPickupTechnicianQuote(
    input: LocalPickupTechnicianQuoteInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.setLocalPickupTechnicianQuote(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async respondToLocalPickupQuote(
    input: LocalPickupClientDecisionInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.respondToLocalPickupQuote(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async markLocalPickupDeviceCollected(
    input: LocalPickupDeviceCollectedInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.markLocalPickupDeviceCollected(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async submitUpsTrackingNumber(
    input: SubmitUpsTrackingInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.submitUpsTrackingNumber(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async updateOrderRepairPhotos(
    input: UpdateRepairPhotosInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderRepairPhotos(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async updateOrderFinalRepairSummary(
    input: UpdateFinalRepairSummaryInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderFinalRepairSummary(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async setOrderArchived(input: {
    orderKey: string;
    archived: boolean;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<RepairOrder | null> {
    const updated = await this.inner.setOrderArchived(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async deleteOrderPermanently(orderKey: string): Promise<boolean> {
    const deleted = await this.inner.deleteOrderPermanently(orderKey);
    if (deleted) {
      this.removeOrderFromCache(orderKey);
    }
    return deleted;
  }

  async updateOrderWarranty(input: UpdateOrderWarrantyInput): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderWarranty(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async updateOrderMaintenance(
    input: UpdateOrderMaintenanceInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.updateOrderMaintenance(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async setOrderRecurringMaintenance(
    input: SetOrderRecurringMaintenanceInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.setOrderRecurringMaintenance(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async spawnRecurringMaintenanceOrder(
    input: SpawnRecurringMaintenanceOrderInput
  ): Promise<RepairOrder | null> {
    const spawned = await this.inner.spawnRecurringMaintenanceOrder(input);
    this.invalidateOrdersCache();
    return spawned;
  }

  async recordMaintenanceEmailDispatch(
    input: RecordMaintenanceEmailInput
  ): Promise<RepairOrder | null> {
    const updated = await this.inner.recordMaintenanceEmailDispatch(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  async confirmOrderDelivery(input: ConfirmOrderDeliveryInput): Promise<RepairOrder | null> {
    const updated = await this.inner.confirmOrderDelivery(input);
    this.upsertOrderInCache(updated);
    return updated;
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
    const res = await this.inner.assignOrderToTechnician(input);
    if (res.order) {
      this.upsertOrderInCache(res.order);
    }
    return res;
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
    const updated = await this.inner.approveOrRejectQuote(input);
    this.upsertOrderInCache(updated);
    return updated;
  }

  // ==================== APPOINTMENTS ====================

  async listMaintenanceAppointments(filter?: {
    userId?: string;
    orderNumber?: string;
  }): Promise<MaintenanceAppointment[]> {
    const now = Date.now();
    let list: MaintenanceAppointment[];
    if (
      APPOINTMENTS_TTL_MS > 0 &&
      this.appointmentsCache &&
      this.appointmentsCache.expiresAt > now
    ) {
      list = this.appointmentsCache.list;
    } else if (this.appointmentsInFlight) {
      list = await this.appointmentsInFlight;
    } else {
      const promise = this.inner
        .listMaintenanceAppointments()
        .then((res) => {
          this.appointmentsCache = {
            list: res,
            expiresAt: Date.now() + APPOINTMENTS_TTL_MS,
          };
          return res;
        })
        .finally(() => {
          this.appointmentsInFlight = null;
        });
      this.appointmentsInFlight = promise;
      list = await promise;
    }

    let filtered = list;
    if (filter?.userId) {
      filtered = filtered.filter((a) => a.userId === filter.userId);
    }
    if (filter?.orderNumber) {
      filtered = filtered.filter((a) => a.orderNumber === filter.orderNumber);
    }
    return [...filtered];
  }

  async createMaintenanceAppointment(
    input: CreateMaintenanceAppointmentInput
  ): Promise<MaintenanceAppointment> {
    const created = await this.inner.createMaintenanceAppointment(input);
    this.appointmentsCache = null;
    this.invalidateOrdersCache();
    return created;
  }

  async updateMaintenanceAppointmentStatus(input: {
    id: string;
    status: MaintenanceAppointmentStatus;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
  }): Promise<MaintenanceAppointment | null> {
    const updated = await this.inner.updateMaintenanceAppointmentStatus(input);
    this.appointmentsCache = null;
    this.invalidateOrdersCache();
    return updated;
  }

  async deleteMaintenanceAppointment(id: string): Promise<boolean> {
    const deleted = await this.inner.deleteMaintenanceAppointment(id);
    this.appointmentsCache = null;
    return deleted;
  }
}

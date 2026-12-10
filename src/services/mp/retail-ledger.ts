import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { openMemoryDatabase, withTransaction, getDb } from "@/db/client";
import {
  applyAddressCreate,
  applyAddressDelete,
  applyAddressUpdate,
  type StoredAddress,
} from "@/domain/mp/address-book";
import { parseAddressInput, parseIdempotencyKey, type AddressInput } from "@/domain/mp/address";
import { proveCatalogBinding, listOfficialMenuSkus } from "@/domain/mp/catalog-map";
import { hashAddressWrite, hashCancel, hashOrderCreate, hashShipment } from "@/domain/mp/hash";
import {
  MENU_LABEL,
  MENU_PRODUCTS,
  findMenuProduct,
  findMenuSku,
  toPublicCatalogItem,
  toPublicProductDetail,
  REST_GUIDANCE,
  type PublicCatalogItem,
  type PublicProductDetail,
  type PublicSku,
} from "@/domain/mp/menu-catalog";
import { formatCnyMinor } from "@/domain/mp/money";
import {
  assertExpectedTotal,
  parseOrderItems,
  quoteFromCatalog,
  type PriceQuote,
} from "@/domain/mp/pricing";
import {
  allocateFifo,
  availableBags,
  consumerHeadline,
  deductShipment,
  releaseReserved,
  reserveOnLots,
  shipmentStatusLabel,
  type LotStock,
} from "@/domain/mp/retail-stock";
import { isPublicStage, nextPublicStage, stageTrack, type PublicStage } from "@/domain/mp/stages";
import { mpErr, mpOk, type Availability, type MpResult, type PaymentStatus } from "@/domain/mp/types";
import { normalizePreviewSubject } from "@/domain/mp/wx-login";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { newId, sha } from "./store";

export type RetailScope = {
  studioId: string;
  ownerId: string;
  storefrontId: string;
  slug: string;
};

/** 未配置云端时，Web、平板和小程序共用的本地工作室范围。 */
export const LOCAL_RETAIL_SCOPE: RetailScope = {
  studioId: "local-studio",
  ownerId: LOCAL_OWNER_ID,
  storefrontId: "local-storefront",
  slug: "local",
};

const ACCESS_TTL_MS = 2 * 60 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type AccountRow = {
  id: string;
  nickname: string | null;
  preview_subject: string | null;
  disabled_at: string | null;
};

export type RetailLogin = {
  session: string;
  expiresAt: string;
  refreshToken: string;
  previewAuth: boolean;
  account: {
    id: string;
    kind: "consumer";
    b2bStatus: "none";
    nickname: string | null;
    preview: boolean;
  };
};

export type RetailPublicOrder = {
  id: string;
  code: string;
  externalStatus: string;
  publicStage: PublicStage;
  stages: Array<{ label: PublicStage; reached: boolean }>;
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  items: Array<{
    skuId: string;
    productId: string;
    name: string;
    productName: string;
    quantity: number;
    unitPriceMinor: number;
    unitPriceText: string;
    lineTotalMinor: number;
    lineTotalText: string;
  }>;
  subtotalMinor: number;
  subtotalText: string;
  shippingFeeMinor: number;
  shippingFeeText: string;
  totalMinor: number;
  totalText: string;
  buyerNote?: string;
  address: AddressInput;
  guidance: string;
  createdAt: string;
  timeline: Array<{ at: string; label: string }>;
  persistence: "studio-ledger";
};

export type ConsumerShipment = {
  shipmentId: string;
  carrier?: string;
  trackingNo?: string;
  postedAt?: string;
  status: string;
};

type OrderRow = {
  id: string;
  code: string;
  customer_account_id: string;
  status: string;
  public_stage: string;
  payment_status: string;
  shipping_address_snapshot: string;
  buyer_note: string;
  subtotal_minor: number;
  shipping_fee_minor: number;
  total_minor: number;
  created_at: string;
  cancelled_at: string | null;
  shipped_at: string | null;
};

/**
 * 消费者零售账：身份、地址、价目映射和成品预留都在调用方传入的同一数据库里。
 * 生产环境不使用本类；那边必须走已配置的云端网关。
 */
export class RetailLedger {
  private readonly now: () => number;
  private readonly rateLimit: boolean;
  private readonly hits = new Map<string, number[]>();

  constructor(
    readonly db: DatabaseSync,
    readonly scope: RetailScope,
    options: { now?: () => number; rateLimit?: boolean } = {},
  ) {
    this.now = options.now ?? Date.now;
    this.rateLimit = options.rateLimit ?? true;
    ensureRetailSchema(db);
    this.ensureStorefront();
  }

  loginPreview(body: unknown, ip: string): MpResult<RetailLogin> {
    if (!this.allow(`login:${ip}`, 10, 60_000)) {
      return mpErr("RATE_LIMITED", "登录过于频繁，请稍后再试");
    }
    const raw = asRecord(body);
    const subject = normalizePreviewSubject(raw?.previewSubject);
    if (!subject.ok) return subject;
    const nickname = optionalNickname(raw?.nickname);
    if (!nickname.ok) return nickname;
    return withTransaction(this.db, () => {
      const existing = this.db
        .prepare(
          `SELECT id, nickname, preview_subject, disabled_at
           FROM mp_customer_accounts
           WHERE storefront_id = ? AND preview_subject = ?`,
        )
        .get(this.scope.storefrontId, subject.value) as AccountRow | undefined;
      const account = existing ?? this.insertAccount({ previewSubject: subject.value, nickname: nickname.value });
      if (account.disabled_at) return mpErr("FORBIDDEN", "这个消费者账号已停用");
      if (existing && nickname.value) this.rename(account.id, nickname.value);
      return mpOk(this.issueSession(account.id, nickname.value ?? account.nickname, true));
    });
  }

  loginWithOpenid(input: {
    openid: string;
    unionid?: string;
    nickname?: string | null;
    ip: string;
  }): MpResult<RetailLogin> {
    if (!this.allow(`wx:${input.ip}`, 10, 60_000)) {
      return mpErr("RATE_LIMITED", "登录过于频繁，请稍后再试");
    }
    const openid = input.openid.trim();
    if (!openid) return mpErr("WX_LOGIN_FAILED", "微信没有返回可用身份");
    return withTransaction(this.db, () => {
      const existing = this.db
        .prepare(
          `SELECT id, nickname, preview_subject, disabled_at
           FROM mp_customer_accounts
           WHERE storefront_id = ? AND wx_openid = ?`,
        )
        .get(this.scope.storefrontId, openid) as AccountRow | undefined;
      const account =
        existing ??
        this.insertAccount({
          wxOpenid: openid,
          wxUnionid: input.unionid,
          nickname: input.nickname ?? null,
        });
      if (account.disabled_at) return mpErr("FORBIDDEN", "这个消费者账号已停用");
      return mpOk(this.issueSession(account.id, input.nickname ?? account.nickname, false));
    });
  }

  refresh(body: unknown): MpResult<RetailLogin> {
    const token = asRecord(body)?.refreshToken;
    if (typeof token !== "string" || !token.startsWith("mpr_")) {
      return mpErr("SESSION_EXPIRED", "刷新令牌无效");
    }
    const nextSession = `mps_${randomBytes(24).toString("base64url")}`;
    const nextRefresh = `mpr_${randomBytes(24).toString("base64url")}`;
    const expiresAt = new Date(this.now() + ACCESS_TTL_MS).toISOString();
    const refreshExpiresAt = new Date(this.now() + REFRESH_TTL_MS).toISOString();
    return withTransaction(this.db, () => {
      const result = this.db
        .prepare(
          `UPDATE mp_customer_sessions
           SET token_hash = ?, refresh_hash = ?, expires_at = ?, refresh_expires_at = ?
           WHERE refresh_hash = ?
             AND revoked_at IS NULL
             AND refresh_expires_at > ?
             AND studio_id = ?
             AND owner_id = ?
             AND storefront_id = ?
             AND account_id IN (
               SELECT id FROM mp_customer_accounts
               WHERE disabled_at IS NULL AND studio_id = ? AND owner_id = ? AND storefront_id = ?
             )`,
        )
        .run(
          sha(nextSession),
          sha(nextRefresh),
          expiresAt,
          refreshExpiresAt,
          sha(token),
          new Date(this.now()).toISOString(),
          this.scope.studioId,
          this.scope.ownerId,
          this.scope.storefrontId,
          this.scope.studioId,
          this.scope.ownerId,
          this.scope.storefrontId,
        );
      if (Number(result.changes) !== 1) return mpErr("SESSION_EXPIRED", "刷新令牌无效");
      const account = this.db
        .prepare(
          `SELECT a.id, a.nickname, a.preview_subject, a.disabled_at
           FROM mp_customer_accounts a
           JOIN mp_customer_sessions s ON s.account_id = a.id
           WHERE s.token_hash = ?`,
        )
        .get(sha(nextSession)) as AccountRow | undefined;
      if (!account) return mpErr("SESSION_EXPIRED", "账号不存在");
      return mpOk({
        session: nextSession,
        refreshToken: nextRefresh,
        expiresAt,
        previewAuth: Boolean(account.preview_subject),
        account: this.publicAccount(account),
      });
    });
  }

  logout(authorization: string | null): MpResult<{ revoked: true }> {
    const token = bearer(authorization);
    if (!token) return mpErr("UNAUTHENTICATED", "请先登录");
    this.db
      .prepare(
        `UPDATE mp_customer_sessions
         SET revoked_at = ?
         WHERE token_hash = ? AND studio_id = ? AND owner_id = ? AND storefront_id = ? AND revoked_at IS NULL`,
      )
      .run(new Date(this.now()).toISOString(), sha(token), this.scope.studioId, this.scope.ownerId, this.scope.storefrontId);
    return mpOk({ revoked: true });
  }

  me(authorization: string | null): MpResult<{ account: RetailLogin["account"] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    return mpOk({ account: account.value.public });
  }

  listAddresses(authorization: string | null): MpResult<{ items: StoredAddress[] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    return mpOk({ items: this.readAddresses(account.value.id) });
  }

  createAddress(
    authorization: string | null,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<{ address: StoredAddress; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const parsed = parseAddressInput(body);
    if (!parsed.ok) return parsed;
    const scopeKey = this.scopeKey(account.value.id, "address.create", key.value);
    const hash = hashAddressWrite({ op: "address.create", ...parsed.value });
    return withTransaction(this.db, () => {
      const previous = this.readIdempotency(scopeKey);
      if (previous) {
        if (previous.request_hash !== hash || !previous.address_id) {
          return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的地址内容");
        }
        const existing = this.readAddresses(account.value.id).find((item) => item.id === previous.address_id);
        if (!existing) return mpErr("NOT_FOUND", "找不到地址");
        return mpOk({ address: existing, idempotent: true });
      }
      const created: StoredAddress = {
        id: newId("addr"),
        createdAt: new Date(this.now()).toISOString(),
        ...parsed.value,
      };
      const next = applyAddressCreate(this.readAddresses(account.value.id), created);
      if (!next.ok) return next;
      this.persistAddresses(account.value.id, next.value);
      this.writeIdempotency(scopeKey, hash, { addressId: created.id });
      const saved = next.value.find((item) => item.id === created.id);
      if (!saved) return mpErr("CONFLICT", "地址没有保存成功");
      return mpOk({ address: saved, idempotent: false });
    });
  }

  updateAddress(
    authorization: string | null,
    addressId: string,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<{ address: StoredAddress; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const parsed = parseAddressInput(body);
    if (!parsed.ok) return parsed;
    const scopeKey = this.scopeKey(account.value.id, "address.update", key.value);
    const hash = hashAddressWrite({ op: "address.update", addressId, ...parsed.value });
    return withTransaction(this.db, () => {
      const previous = this.readIdempotency(scopeKey);
      if (previous) {
        if (previous.request_hash !== hash) {
          return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的地址内容");
        }
        const existing = this.readAddresses(account.value.id).find((item) => item.id === addressId);
        if (!existing) return mpErr("NOT_FOUND", "找不到地址");
        return mpOk({ address: existing, idempotent: true });
      }
      const next = applyAddressUpdate(this.readAddresses(account.value.id), addressId, parsed.value);
      if (!next.ok) return next;
      this.persistAddresses(account.value.id, next.value);
      this.writeIdempotency(scopeKey, hash, { addressId });
      const saved = next.value.find((item) => item.id === addressId);
      if (!saved) return mpErr("NOT_FOUND", "找不到地址");
      return mpOk({ address: saved, idempotent: false });
    });
  }

  deleteAddress(authorization: string | null, addressId: string): MpResult<{ deleted: true }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    return withTransaction(this.db, () => {
      const next = applyAddressDelete(this.readAddresses(account.value.id), addressId);
      if (!next.ok) return next;
      this.persistAddresses(account.value.id, next.value);
      return mpOk({ deleted: true });
    });
  }

  catalog(query: { q?: string; cursor?: string; limit?: string }): MpResult<{
    menuLabel: typeof MENU_LABEL;
    items: Array<PublicCatalogItem & { availability: Availability }>;
    nextCursor: string | null;
  }> {
    const limit = clampLimit(query.limit);
    const offset = decodeCursor(query.cursor);
    const q = query.q?.trim().toLowerCase();
    const filtered = MENU_PRODUCTS.filter((product) => this.isOffered(product.productId))
      .filter((product) => !q || `${product.name} ${product.nameEn}`.toLowerCase().includes(q))
      .slice(offset, offset + limit + 1);
    const items = filtered.slice(0, limit).map((product) => ({
      ...toPublicCatalogItem(product),
      availability: product.skus.some((sku) => this.menuAvailability(sku.skuId, 1) === "in_stock")
        ? "in_stock" as const
        : "out_of_stock" as const,
    }));
    const next = filtered.length > limit ? String(offset + limit) : null;
    return mpOk({ menuLabel: MENU_LABEL, items, nextCursor: next });
  }

  product(productId: string): MpResult<{ menuLabel: typeof MENU_LABEL; product: PublicProductDetail & {
    availability: Availability;
    skus: Array<PublicSku & { availability: Availability }>;
  } }> {
    const product = findMenuProduct(productId);
    if (!product || !this.isOffered(productId)) return mpErr("NOT_FOUND", "找不到商品");
    const detail = toPublicProductDetail(product);
    const skus = detail.skus.map((sku) => ({
      ...sku,
      availability: this.menuAvailability(sku.skuId, 1),
    }));
    return mpOk({
      menuLabel: MENU_LABEL,
      product: {
        ...detail,
        availability: skus.some((sku) => sku.availability === "in_stock") ? "in_stock" : "out_of_stock",
        skus,
      },
    });
  }

  previewOrder(authorization: string | null, body: unknown): MpResult<PriceQuote & { menuLabel: typeof MENU_LABEL; persistence: "studio-ledger" }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const built = this.buildQuote(body);
    if (!built.ok) return built;
    if (built.value.addressId) {
      const owned = this.readAddresses(account.value.id).some((item) => item.id === built.value.addressId);
      if (!owned) return mpErr("ADDRESS_REQUIRED", "请先选择收货地址");
    }
    return mpOk({ menuLabel: MENU_LABEL, persistence: "studio-ledger", ...built.value.quote });
  }

  createOrder(
    authorization: string | null,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<{ order: RetailPublicOrder; idempotent: boolean; persistence: "studio-ledger" }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    if (!this.allow(`order:${account.value.id}`, 5, 60_000)) {
      return mpErr("RATE_LIMITED", "下单过于频繁，请稍后再试");
    }
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const raw = asRecord(body);
    const items = parseOrderItems(raw?.items);
    if (!items.ok) return items;
    const buyerNote = noteOf(raw?.buyerNote);
    if (!buyerNote.ok) return buyerNote;
    const expectedRaw = raw?.expectedTotalMinor;
    if (typeof expectedRaw !== "number" || !Number.isInteger(expectedRaw)) {
      return mpErr("INVALID_INPUT", "请携带服务端试算的 expectedTotalMinor");
    }
    const addressId = raw?.addressId;
    if (typeof addressId !== "string" || !addressId) return mpErr("ADDRESS_REQUIRED", "请先选择收货地址");
    const scopeKey = this.scopeKey(account.value.id, "order.create", key.value);
    const hash = hashOrderCreate({
      items: items.value,
      addressId,
      buyerNote: buyerNote.value,
      expectedTotalMinor: expectedRaw,
    });
    return withTransaction(this.db, () => {
      const previous = this.readIdempotency(scopeKey);
      if (previous) {
        if (previous.request_hash !== hash || !previous.order_id) {
          return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的订单内容");
        }
        const existing = this.readOwnOrder(account.value.id, previous.order_id);
        if (!existing) return mpErr("NOT_FOUND", "找不到订单");
        return mpOk({ order: this.toPublicOrder(existing), idempotent: true, persistence: "studio-ledger" as const });
      }
      const address = this.readAddresses(account.value.id).find((item) => item.id === addressId);
      if (!address) return mpErr("ADDRESS_REQUIRED", "请先选择收货地址");
      const resolved = this.resolveLines(items.value);
      if (!resolved.ok) return resolved;
      const expected = assertExpectedTotal(resolved.value.quote, expectedRaw);
      if (!expected.ok) return expected;
      if (!resolved.value.quote.sellable) {
        return mpErr("PRODUCT_UNAVAILABLE", "有商品尚未对应到可售库存，无法提交");
      }
      const now = new Date(this.now()).toISOString();
      const orderId = newId("ord");
      const code = orderCode(this.now());
      this.db
        .prepare(
          `INSERT INTO mp_orders (
             id, studio_id, owner_id, storefront_id, customer_account_id, code, status, public_stage,
             payment_status, shipping_address_snapshot, buyer_note, subtotal_minor, shipping_fee_minor,
             total_minor, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_confirmation', '已下单', 'offline_pending', ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          orderId,
          this.scope.studioId,
          this.scope.ownerId,
          this.scope.storefrontId,
          account.value.id,
          code,
          JSON.stringify(snapshotAddress(address)),
          buyerNote.value,
          resolved.value.quote.subtotalMinor,
          resolved.value.quote.totalMinor,
          now,
          now,
        );
      resolved.value.lines.forEach((line, index) => {
        const itemId = newId("item");
        this.db
          .prepare(
            `INSERT INTO mp_order_items (
               id, order_id, line_no, mp_catalog_sku_id, internal_sku_id, mp_sku_id, mp_product_id,
               product_name, sku_name, net_weight_grams, quantity_bags, unit_price_minor, line_total_minor
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            itemId,
            orderId,
            index + 1,
            line.mappingId,
            line.internalSkuId,
            line.mpSkuId,
            line.mpProductId,
            line.productName,
            line.skuName,
            line.netWeightGrams,
            line.quantity,
            line.priceMinor,
            line.priceMinor * line.quantity,
          );
        for (const allocation of line.allocations) {
          this.db
            .prepare(
              `INSERT INTO mp_order_reservations (
                 id, studio_id, owner_id, order_id, order_item_id, finished_lot_id,
                 quantity_bags, fulfilled_bags, status, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)`,
            )
            .run(
              newId("res"),
              this.scope.studioId,
              this.scope.ownerId,
              orderId,
              itemId,
              allocation.lotId,
              allocation.quantityBags,
              now,
              now,
            );
          this.writeMovement({
            lotId: allocation.lotId,
            movementType: "reservation",
            direction: "out",
            quantityBags: allocation.quantityBags,
            onHand: allocation.onHandBags,
            reserved: allocation.reservedBags,
            referenceType: "mp_order",
            referenceId: orderId,
            notes: "消费者下单预留已放行成品",
            now,
          });
        }
      });
      this.writeIdempotency(scopeKey, hash, { orderId });
      const stored = this.readOwnOrder(account.value.id, orderId);
      if (!stored) return mpErr("CONFLICT", "订单没有保存成功");
      return mpOk({ order: this.toPublicOrder(stored), idempotent: false, persistence: "studio-ledger" as const });
    });
  }

  listOrders(authorization: string | null, status: string | null): MpResult<{ items: RetailPublicOrder[] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const rows = this.db
      .prepare(
        `SELECT * FROM mp_orders
         WHERE customer_account_id = ? AND studio_id = ? AND owner_id = ?
         ORDER BY created_at DESC`,
      )
      .all(account.value.id, this.scope.studioId, this.scope.ownerId) as OrderRow[];
    const items = rows
      .map((row) => this.toPublicOrder(row))
      .filter((order) => !status || order.externalStatus === status);
    return mpOk({ items });
  }

  getOrder(authorization: string | null, orderId: string): MpResult<{ order: RetailPublicOrder }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const row = this.readOwnOrder(account.value.id, orderId);
    if (!row) return mpErr("NOT_FOUND", "找不到订单");
    return mpOk({ order: this.toPublicOrder(row) });
  }

  cancelOrder(
    authorization: string | null,
    orderId: string,
    idempotencyHeader: string | null,
  ): MpResult<{ order: RetailPublicOrder; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const scopeKey = this.scopeKey(account.value.id, "order.cancel", key.value);
    const hash = hashCancel(orderId);
    return withTransaction(this.db, () => {
      const previous = this.readIdempotency(scopeKey);
      const order = this.readOwnOrder(account.value.id, orderId);
      if (!order) return mpErr("NOT_FOUND", "找不到订单");
      if (previous) {
        if (previous.request_hash !== hash || previous.order_id !== order.id) {
          return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的取消请求");
        }
        return mpOk({ order: this.toPublicOrder(order), idempotent: true });
      }
      if (order.status !== "awaiting_confirmation") {
        return mpErr("CONFLICT", "商家已接单，不能取消");
      }
      const now = new Date(this.now()).toISOString();
      const reservations = this.db
        .prepare(
          `SELECT * FROM mp_order_reservations
           WHERE order_id = ? AND status IN ('active', 'partially_fulfilled')`,
        )
        .all(order.id) as ReservationRow[];
      for (const reservation of reservations) {
        const remaining = reservation.quantity_bags - reservation.fulfilled_bags;
        if (remaining > 0) {
          const released = this.adjustLot(reservation.finished_lot_id, (lot) => releaseReserved(lot, remaining));
          if (!released.ok) return released;
          this.writeMovement({
            lotId: reservation.finished_lot_id,
            movementType: "reservation_release",
            direction: "in",
            quantityBags: remaining,
            onHand: released.value.onHandBags,
            reserved: released.value.reservedBags,
            referenceType: "mp_order",
            referenceId: order.id,
            notes: "取消订单释放未出库预留",
            now,
          });
        }
        this.db
          .prepare(`UPDATE mp_order_reservations SET status = 'released', updated_at = ? WHERE id = ?`)
          .run(now, reservation.id);
      }
      this.db
        .prepare(
          `UPDATE mp_orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?`,
        )
        .run(now, now, order.id);
      this.writeIdempotency(scopeKey, hash, { orderId: order.id });
      const stored = this.readOwnOrder(account.value.id, order.id);
      if (!stored) return mpErr("NOT_FOUND", "找不到订单");
      return mpOk({ order: this.toPublicOrder(stored), idempotent: false });
    });
  }

  shipments(authorization: string | null, orderId: string): MpResult<{ items: ConsumerShipment[] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const order = this.readOwnOrder(account.value.id, orderId);
    if (!order) return mpErr("NOT_FOUND", "找不到订单");
    return mpOk({ items: this.consumerShipments(order.id) });
  }

  merchantCatalog() {
    return {
      menuLabel: MENU_LABEL,
      items: MENU_PRODUCTS.map((product) => ({
        ...toPublicCatalogItem(product),
        offered: this.isOffered(product.productId),
      })),
    };
  }

  setOffered(productId: string, offered: boolean): MpResult<{ productId: string; offered: boolean }> {
    if (!findMenuProduct(productId)) return mpErr("NOT_FOUND", "价目上没有这个品种");
    this.db
      .prepare(
        `INSERT INTO mp_menu_offers (storefront_id, mp_product_id, offered)
         VALUES (?, ?, ?)
         ON CONFLICT(storefront_id, mp_product_id) DO UPDATE SET offered = excluded.offered`,
      )
      .run(this.scope.storefrontId, productId, offered ? 1 : 0);
    return mpOk({ productId, offered });
  }

  merchantMappings() {
    const bound = this.db
      .prepare(
        `SELECT mp_sku_id, internal_product_id, internal_sku_id, enabled
         FROM mp_catalog_skus WHERE storefront_id = ?`,
      )
      .all(this.scope.storefrontId) as Array<{
      mp_sku_id: string;
      internal_product_id: string;
      internal_sku_id: string;
      enabled: number;
    }>;
    const bySku = new Map(bound.map((row) => [row.mp_sku_id, row]));
    return {
      items: listOfficialMenuSkus().map((sku) => {
        const row = bySku.get(sku.mpSkuId);
        return {
          mpSkuId: sku.mpSkuId,
          mpProductId: sku.mpProductId,
          productName: sku.productName,
          skuName: sku.skuName,
          netWeightGrams: sku.netWeightGrams,
          unitLabel: sku.unitLabel,
          priceMinor: sku.priceMinor,
          priceText: formatCnyMinor(sku.priceMinor),
          mapped: Boolean(row && row.enabled === 1),
          internalProductId: row?.internal_product_id ?? null,
          internalSkuId: row?.internal_sku_id ?? null,
        };
      }),
    };
  }

  bindCatalogSku(input: {
    mpSkuId: string;
    productId: string;
    skuId: string;
  }): MpResult<{ mpSkuId: string; mapped: true }> {
    const sku = this.db
      .prepare(
        `SELECT id, product_id, net_weight_grams, unit_label
         FROM skus WHERE id = ? AND owner_id = ?`,
      )
      .get(input.skuId, this.scope.ownerId) as
      | { id: string; product_id: string; net_weight_grams: number; unit_label: string }
      | undefined;
    if (!sku) {
      return mpErr("NOT_FOUND", "找不到这个规格。不会按名称或净含量另找");
    }
    const proved = proveCatalogBinding(input.mpSkuId, input.productId, {
      skuId: sku.id,
      productId: sku.product_id,
      netWeightGrams: sku.net_weight_grams,
      unitLabel: sku.unit_label,
    });
    if (!proved.ok) return proved;
    const now = new Date(this.now()).toISOString();
    this.db
      .prepare(
        `INSERT INTO mp_catalog_skus (
           id, storefront_id, mp_sku_id, mp_product_id, internal_product_id, internal_sku_id,
           product_name_snapshot, sku_name_snapshot, net_weight_grams, unit_label, price_minor,
           enabled, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(storefront_id, mp_sku_id) DO UPDATE SET
           mp_product_id = excluded.mp_product_id,
           internal_product_id = excluded.internal_product_id,
           internal_sku_id = excluded.internal_sku_id,
           product_name_snapshot = excluded.product_name_snapshot,
           sku_name_snapshot = excluded.sku_name_snapshot,
           net_weight_grams = excluded.net_weight_grams,
           unit_label = excluded.unit_label,
           price_minor = excluded.price_minor,
           enabled = 1,
           updated_at = excluded.updated_at`,
      )
      .run(
        newId("map"),
        this.scope.storefrontId,
        proved.value.mpSkuId,
        proved.value.mpProductId,
        proved.value.internalProductId,
        proved.value.internalSkuId,
        proved.value.productName,
        proved.value.skuName,
        proved.value.netWeightGrams,
        proved.value.unitLabel,
        proved.value.priceMinor,
        now,
        now,
      );
    return mpOk({ mpSkuId: proved.value.mpSkuId, mapped: true });
  }

  hasOrder(orderId: string): boolean {
    const row = this.db
      .prepare(`SELECT id FROM mp_orders WHERE id = ? AND studio_id = ? AND owner_id = ?`)
      .get(orderId, this.scope.studioId, this.scope.ownerId) as { id: string } | undefined;
    return Boolean(row);
  }

  merchantOrders() {
    const rows = this.db
      .prepare(
        `SELECT * FROM mp_orders WHERE studio_id = ? AND owner_id = ? ORDER BY created_at DESC`,
      )
      .all(this.scope.studioId, this.scope.ownerId) as OrderRow[];
    return {
      items: rows.map((row) => {
        const pub = this.toPublicOrder(row);
        return {
          id: pub.id,
          code: pub.code,
          externalStatus: pub.externalStatus,
          publicStage: pub.publicStage,
          totalText: pub.totalText,
          createdAt: pub.createdAt,
          canShip: this.canShip(row),
          fulfillmentStatus: pub.externalStatus,
        };
      }),
    };
  }

  advance(orderId: string, stage: unknown): MpResult<{ order: ReturnType<RetailLedger["merchantOrders"]>["items"][number] }> {
    if (!isPublicStage(stage)) return mpErr("INVALID_INPUT", "进度阶段不正确");
    return withTransaction(this.db, () => {
      const order = this.readStudioOrder(orderId);
      if (!order || order.status === "cancelled") return mpErr("NOT_FOUND", "找不到可推进的订单");
      if (!isPublicStage(order.public_stage)) return mpErr("CONFLICT", "订单进度已损坏");
      const expected = nextPublicStage(order.public_stage);
      if (stage !== expected) {
        return mpErr("CONFLICT", expected ? `只能推进到${expected}` : "已经是最后阶段");
      }
      const now = new Date(this.now()).toISOString();
      let status = order.status;
      let confirmedAt: string | null = null;
      if (stage === "已接单" && status === "awaiting_confirmation") {
        status = "confirmed";
        confirmedAt = now;
      } else if ((stage === "排单烘焙" || stage === "烘焙完成" || stage === "杯测完成") && status === "confirmed") {
        status = "preparing";
      }
      this.db
        .prepare(
          `UPDATE mp_orders
           SET public_stage = ?, status = ?, confirmed_at = COALESCE(?, confirmed_at), updated_at = ?
           WHERE id = ?`,
        )
        .run(stage, status, confirmedAt, now, order.id);
      const stored = this.readStudioOrder(order.id);
      if (!stored) return mpErr("NOT_FOUND", "找不到可推进的订单");
      const pub = this.toPublicOrder(stored);
      return mpOk({
        order: {
          id: pub.id,
          code: pub.code,
          externalStatus: pub.externalStatus,
          publicStage: pub.publicStage,
          totalText: pub.totalText,
          createdAt: pub.createdAt,
          canShip: this.canShip(stored),
          fulfillmentStatus: pub.externalStatus,
        },
      });
    });
  }

  ship(
    orderId: string,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<{ shipmentId: string; idempotent: boolean }> {
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const raw = asRecord(body);
    const carrier = requiredText(raw?.carrierName, "承运商", 40);
    if (!carrier.ok) return carrier;
    const tracking = requiredText(raw?.trackingNumber, "运单号", 40);
    if (!tracking.ok) return tracking;
    const requested = parseShipLines(raw?.lines);
    if (!requested.ok) return requested;
    const mode = requested.value === "all" ? "all" : "lines";
    const hash = hashShipment({
      orderId,
      carrierName: carrier.value,
      trackingNumber: tracking.value,
      mode,
      lines: mode === "lines" && requested.value !== "all" ? requested.value : [],
    });
    const scopeKey = `retail:${this.scope.studioId}:merchant:order.ship:${orderId}:${key.value}`;
    return withTransaction(this.db, () => {
      const previous = this.readIdempotency(scopeKey);
      if (previous) {
        if (previous.request_hash !== hash || !previous.shipment_id) {
          return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的发货内容");
        }
        return mpOk({ shipmentId: previous.shipment_id, idempotent: true });
      }
      const order = this.readStudioOrder(orderId);
      if (!order) return mpErr("NOT_FOUND", "找不到订单");
      if (!this.canShip(order)) return mpErr("CONFLICT", "请先接单，再按本单预留发货");
      const open = this.openReservations(order.id);
      const lines = requested.value === "all" ? open.map((row) => ({
        reservationId: row.id,
        quantityBags: row.quantity_bags - row.fulfilled_bags,
      })) : requested.value;
      if (lines.length === 0) return mpErr("CONFLICT", "这张订单没有剩余可发数量");
      const now = new Date(this.now()).toISOString();
      const shipmentId = newId("shp");
      const locked = [...lines].sort((a, b) => a.reservationId.localeCompare(b.reservationId));
      for (const line of locked) {
        const reservation = open.find((row) => row.id === line.reservationId);
        if (!reservation) return mpErr("NOT_FOUND", "找不到这张订单上的预留");
        const remaining = reservation.quantity_bags - reservation.fulfilled_bags;
        if (line.quantityBags > remaining) {
          return mpErr("INSUFFICIENT_STOCK", "出库超过本单剩余预留");
        }
        const deducted = this.adjustLot(reservation.finished_lot_id, (lot) => deductShipment(lot, line.quantityBags));
        if (!deducted.ok) return deducted;
        const fulfilled = reservation.fulfilled_bags + line.quantityBags;
        const status = fulfilled >= reservation.quantity_bags ? "fulfilled" : "partially_fulfilled";
        this.db
          .prepare(
            `UPDATE mp_order_reservations
             SET fulfilled_bags = ?, status = ?, updated_at = ? WHERE id = ?`,
          )
          .run(fulfilled, status, now, reservation.id);
        this.db
          .prepare(
            `INSERT INTO mp_shipment_lines (
               id, shipment_id, order_item_id, reservation_id, finished_lot_id, quantity_bags
             ) VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(newId("sln"), shipmentId, reservation.order_item_id, reservation.id, reservation.finished_lot_id, line.quantityBags);
        this.writeMovement({
          lotId: reservation.finished_lot_id,
          movementType: "shipment",
          direction: "out",
          quantityBags: line.quantityBags,
          onHand: deducted.value.onHandBags,
          reserved: deducted.value.reservedBags,
          referenceType: "mp_shipment",
          referenceId: shipmentId,
          notes: "消费者订单按预留出库",
          now,
        });
      }
      this.db
        .prepare(
          `INSERT INTO mp_shipments (
             id, studio_id, owner_id, order_id, code, carrier_name, tracking_number, status,
             idempotency_key, shipped_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'shipped', ?, ?, ?, ?)`,
        )
        .run(
          shipmentId,
          this.scope.studioId,
          this.scope.ownerId,
          order.id,
          `MS-${order.code}-${shipmentId.slice(-4).toUpperCase()}`,
          carrier.value,
          tracking.value,
          key.value,
          now,
          now,
          now,
        );
      this.db
        .prepare(
          `INSERT INTO mp_shipment_events (id, shipment_id, status, note, created_at) VALUES (?, ?, 'shipped', NULL, ?)`,
        )
        .run(newId("evt"), shipmentId, now);
      this.refreshFulfillment(order.id, now);
      this.writeIdempotency(scopeKey, hash, { shipmentId, orderId: order.id });
      return mpOk({ shipmentId, idempotent: false });
    });
  }

  updateShipment(shipmentId: string, body: unknown): MpResult<{ shipmentId: string; status: string }> {
    const status = asRecord(body)?.status;
    if (status !== "in_transit" && status !== "delivered" && status !== "exception") {
      return mpErr("INVALID_INPUT", "物流状态只能改为运输中、已送达或异常");
    }
    return withTransaction(this.db, () => {
      const shipment = this.db
        .prepare(`SELECT * FROM mp_shipments WHERE id = ? AND studio_id = ? AND owner_id = ?`)
        .get(shipmentId, this.scope.studioId, this.scope.ownerId) as { id: string; order_id: string; status: string } | undefined;
      if (!shipment) return mpErr("NOT_FOUND", "找不到物流单");
      if (shipment.status === "cancelled") return mpErr("CONFLICT", "已取消的物流单不能再更新");
      const now = new Date(this.now()).toISOString();
      this.db
        .prepare(
          `UPDATE mp_shipments
           SET status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN ? ELSE delivered_at END, updated_at = ?
           WHERE id = ?`,
        )
        .run(status, status, now, now, shipment.id);
      this.db
        .prepare(`INSERT INTO mp_shipment_events (id, shipment_id, status, note, created_at) VALUES (?, ?, ?, NULL, ?)`)
        .run(newId("evt"), shipment.id, status, now);
      this.refreshFulfillment(shipment.order_id, now);
      return mpOk({ shipmentId: shipment.id, status: shipmentStatusLabel(status) });
    });
  }

  private ensureStorefront(): void {
    const existing = this.db
      .prepare(`SELECT studio_id, owner_id FROM mp_storefronts WHERE id = ?`)
      .get(this.scope.storefrontId) as { studio_id: string; owner_id: string } | undefined;
    if (existing) {
      if (existing.studio_id !== this.scope.studioId || existing.owner_id !== this.scope.ownerId) {
        throw new Error("店面已经绑定到另一个工作室");
      }
      return;
    }
    const now = new Date(this.now()).toISOString();
    this.db
      .prepare(
        `INSERT INTO mp_storefronts (id, studio_id, owner_id, slug, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(this.scope.storefrontId, this.scope.studioId, this.scope.ownerId, this.scope.slug, now, now);
  }

  private insertAccount(input: {
    previewSubject?: string;
    wxOpenid?: string;
    wxUnionid?: string;
    nickname: string | null;
  }): AccountRow {
    const id = newId("cus");
    const now = new Date(this.now()).toISOString();
    this.db
      .prepare(
        `INSERT INTO mp_customer_accounts (
           id, studio_id, owner_id, storefront_id, wx_openid, wx_unionid, preview_subject, nickname, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        this.scope.studioId,
        this.scope.ownerId,
        this.scope.storefrontId,
        input.wxOpenid ?? null,
        input.wxUnionid ?? null,
        input.previewSubject ?? null,
        input.nickname,
        now,
      );
    return { id, nickname: input.nickname, preview_subject: input.previewSubject ?? null, disabled_at: null };
  }

  private rename(accountId: string, nickname: string): void {
    this.db.prepare(`UPDATE mp_customer_accounts SET nickname = ? WHERE id = ?`).run(nickname, accountId);
  }

  private issueSession(accountId: string, nickname: string | null, previewAuth: boolean): RetailLogin {
    const session = `mps_${randomBytes(24).toString("base64url")}`;
    const refreshToken = `mpr_${randomBytes(24).toString("base64url")}`;
    const expiresAt = new Date(this.now() + ACCESS_TTL_MS).toISOString();
    const refreshExpiresAt = new Date(this.now() + REFRESH_TTL_MS).toISOString();
    this.db
      .prepare(
        `INSERT INTO mp_customer_sessions (
           token_hash, refresh_hash, account_id, studio_id, owner_id, storefront_id, expires_at, refresh_expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sha(session),
        sha(refreshToken),
        accountId,
        this.scope.studioId,
        this.scope.ownerId,
        this.scope.storefrontId,
        expiresAt,
        refreshExpiresAt,
      );
    return {
      session,
      refreshToken,
      expiresAt,
      previewAuth,
      account: {
        id: accountId,
        kind: "consumer",
        b2bStatus: "none",
        nickname,
        preview: previewAuth,
      },
    };
  }

  private requireAccount(authorization: string | null): MpResult<{ id: string; public: RetailLogin["account"] }> {
    const token = bearer(authorization);
    if (!token || !token.startsWith("mps_")) return mpErr("UNAUTHENTICATED", "请先登录");
    const row = this.db
      .prepare(
        `SELECT a.id, a.nickname, a.preview_subject, a.disabled_at, s.expires_at, s.revoked_at,
                s.studio_id, s.owner_id, s.storefront_id
         FROM mp_customer_sessions s
         JOIN mp_customer_accounts a ON a.id = s.account_id
         WHERE s.token_hash = ?`,
      )
      .get(sha(token)) as
      | (AccountRow & {
          expires_at: string;
          revoked_at: string | null;
          studio_id: string;
          owner_id: string;
          storefront_id: string;
        })
      | undefined;
    if (!row || row.revoked_at) return mpErr("UNAUTHENTICATED", "请先登录");
    if (
      row.studio_id !== this.scope.studioId ||
      row.owner_id !== this.scope.ownerId ||
      row.storefront_id !== this.scope.storefrontId
    ) {
      return mpErr("UNAUTHENTICATED", "请先登录");
    }
    if (row.expires_at <= new Date(this.now()).toISOString()) return mpErr("SESSION_EXPIRED", "登录已过期，请重新登录");
    if (row.disabled_at) return mpErr("FORBIDDEN", "这个消费者账号已停用");
    return mpOk({ id: row.id, public: this.publicAccount(row) });
  }

  private publicAccount(account: AccountRow): RetailLogin["account"] {
    return {
      id: account.id,
      kind: "consumer",
      b2bStatus: "none",
      nickname: account.nickname,
      preview: Boolean(account.preview_subject),
    };
  }

  private readAddresses(accountId: string): StoredAddress[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, phone, province, city, district, detail, is_default, created_at
         FROM mp_customer_addresses WHERE account_id = ? ORDER BY created_at, id`,
      )
      .all(accountId) as unknown as Array<AddressInput & { id: string; is_default: number; created_at: string }>;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      province: row.province,
      city: row.city,
      district: row.district,
      detail: row.detail,
      isDefault: row.is_default === 1,
      createdAt: row.created_at,
    }));
  }

  private persistAddresses(accountId: string, next: StoredAddress[]): void {
    this.db.prepare(`UPDATE mp_customer_addresses SET is_default = 0 WHERE account_id = ?`).run(accountId);
    const keep = new Set(next.map((row) => row.id));
    const current = this.db
      .prepare(`SELECT id FROM mp_customer_addresses WHERE account_id = ?`)
      .all(accountId) as Array<{ id: string }>;
    for (const row of current) {
      if (!keep.has(row.id)) {
        this.db.prepare(`DELETE FROM mp_customer_addresses WHERE id = ? AND account_id = ?`).run(row.id, accountId);
      }
    }
    for (const row of next) {
      const exists = current.some((item) => item.id === row.id);
      if (!exists) {
        this.db
          .prepare(
            `INSERT INTO mp_customer_addresses (
               id, account_id, name, phone, province, city, district, detail, is_default, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            row.id,
            accountId,
            row.name,
            row.phone,
            row.province,
            row.city,
            row.district,
            row.detail,
            row.isDefault ? 1 : 0,
            row.createdAt,
          );
      } else {
        this.db
          .prepare(
            `UPDATE mp_customer_addresses
             SET name = ?, phone = ?, province = ?, city = ?, district = ?, detail = ?, is_default = ?
             WHERE id = ? AND account_id = ?`,
          )
          .run(
            row.name,
            row.phone,
            row.province,
            row.city,
            row.district,
            row.detail,
            row.isDefault ? 1 : 0,
            row.id,
            accountId,
          );
      }
    }
  }

  private isOffered(productId: string): boolean {
    const row = this.db
      .prepare(`SELECT offered FROM mp_menu_offers WHERE storefront_id = ? AND mp_product_id = ?`)
      .get(this.scope.storefrontId, productId) as { offered: number } | undefined;
    return !row || row.offered === 1;
  }

  private menuAvailability(mpSkuId: string, quantity: number): Availability {
    const menu = findMenuSku(mpSkuId);
    if (!menu) return "out_of_stock";
    const mapping = this.verifyMapping(menu);
    if (!mapping.ok) return "out_of_stock";
    const bags = this.readLots(mapping.value.internal_sku_id).reduce((sum, lot) => sum + availableBags(lot), 0);
    return bags >= quantity ? "in_stock" : "out_of_stock";
  }

  private readMapping(mpSkuId: string): {
    id: string;
    internal_sku_id: string;
    internal_product_id: string;
    price_minor: number;
    enabled: number;
  } | undefined {
    return this.db
      .prepare(
        `SELECT id, internal_sku_id, internal_product_id, price_minor, enabled
         FROM mp_catalog_skus WHERE storefront_id = ? AND mp_sku_id = ?`,
      )
      .get(this.scope.storefrontId, mpSkuId) as
      | { id: string; internal_sku_id: string; internal_product_id: string; price_minor: number; enabled: number }
      | undefined;
  }

  private verifyMapping(
    menu: NonNullable<ReturnType<typeof findMenuSku>>,
  ): MpResult<NonNullable<ReturnType<RetailLedger["readMapping"]>>> {
    const mapping = this.readMapping(menu.skuId);
    if (!mapping || mapping.enabled !== 1) {
      return mpErr("PRODUCT_UNAVAILABLE", "这个规格还没有对应到库存规格，不能下单", { skuId: menu.skuId });
    }
    if (mapping.price_minor !== menu.priceMinor) {
      return mpErr("PRODUCT_UNAVAILABLE", "映射售价和官方价目不一致，已停止下单");
    }
    const sku = this.db
      .prepare(`SELECT id, product_id, net_weight_grams, unit_label FROM skus WHERE id = ? AND owner_id = ?`)
      .get(mapping.internal_sku_id, this.scope.ownerId) as
      | { id: string; product_id: string; net_weight_grams: number; unit_label: string }
      | undefined;
    if (!sku) return mpErr("PRODUCT_UNAVAILABLE", "映射指向的库存规格已经不存在");
    const proved = proveCatalogBinding(menu.skuId, mapping.internal_product_id, {
      skuId: sku.id,
      productId: sku.product_id,
      netWeightGrams: sku.net_weight_grams,
      unitLabel: sku.unit_label,
    });
    return proved.ok ? mpOk(mapping) : proved;
  }

  private buildQuote(body: unknown): MpResult<{ quote: PriceQuote; addressId: string }> {
    const raw = asRecord(body);
    const items = parseOrderItems(raw?.items);
    if (!items.ok) return items;
    const quote = quoteFromCatalog((skuId) => {
      const menu = findMenuSku(skuId);
      if (!menu || !this.isOffered(menu.product.productId)) return undefined;
      return {
        skuId: menu.skuId,
        productId: menu.product.productId,
        productName: menu.product.name,
        name: menu.name,
        netWeightGrams: menu.netWeightGrams,
        unitLabel: menu.unitLabel,
        priceMinor: menu.priceMinor,
        availability: this.menuAvailability(menu.skuId, 1),
        minOrderQty: menu.minOrderQty,
      };
    }, items.value);
    if (!quote.ok) return quote;
    const addressId = raw?.addressId;
    if (addressId !== undefined && addressId !== null && typeof addressId !== "string") {
      return mpErr("INVALID_INPUT", "地址不正确");
    }
    const withStock = {
      ...quote.value,
      sellable:
        quote.value.sellable &&
        items.value.every((item) => this.menuAvailability(item.skuId, item.quantity) === "in_stock"),
    };
    return mpOk({ quote: withStock, addressId: typeof addressId === "string" ? addressId : "" });
  }

  private resolveLines(items: Array<{ skuId: string; quantity: number }>): MpResult<{
    quote: PriceQuote;
    lines: Array<{
      mappingId: string;
      internalSkuId: string;
      mpSkuId: string;
      mpProductId: string;
      productName: string;
      skuName: string;
      netWeightGrams: number;
      quantity: number;
      priceMinor: number;
      allocations: Array<{ lotId: string; quantityBags: number; onHandBags: number; reservedBags: number }>;
    }>;
  }> {
    const working = new Map<string, LotStock>();
    const lines = [];
    for (const item of items) {
      const menu = findMenuSku(item.skuId);
      if (!menu || !this.isOffered(menu.product.productId)) {
        return mpErr("PRODUCT_UNAVAILABLE", "商品未上架", { skuId: item.skuId });
      }
      const verified = this.verifyMapping(menu);
      if (!verified.ok) return verified;
      const mapping = verified.value;
      const internalSkuId = mapping.internal_sku_id;
      if (!working.has(internalSkuId)) {
        for (const lot of this.readLots(internalSkuId)) working.set(lot.id, lot);
      }
      const lots = [...working.values()].filter((lot) => this.lotSku(lot.id) === internalSkuId);
      const allocation = allocateFifo(lots, item.quantity);
      if (!allocation.ok) return allocation;
      const reserved = reserveOnLots(lots, allocation.value);
      if (!reserved.ok) return reserved;
      for (const lot of reserved.value) working.set(lot.id, lot);
      const written = this.persistLots(reserved.value);
      if (!written.ok) return written;
      lines.push({
        mappingId: mapping.id,
        internalSkuId,
        mpSkuId: menu.skuId,
        mpProductId: menu.product.productId,
        productName: menu.product.name,
        skuName: menu.name,
        netWeightGrams: menu.netWeightGrams,
        quantity: item.quantity,
        priceMinor: menu.priceMinor,
        allocations: allocation.value.map((part) => {
          const lot = reserved.value.find((itemLot) => itemLot.id === part.lotId);
          return {
            lotId: part.lotId,
            quantityBags: part.quantityBags,
            onHandBags: lot?.onHandBags ?? 0,
            reservedBags: lot?.reservedBags ?? 0,
          };
        }),
      });
    }
    const quote = quoteFromCatalog(
      (skuId) => {
        const menu = findMenuSku(skuId);
        if (!menu) return undefined;
        return {
          skuId: menu.skuId,
          productId: menu.product.productId,
          productName: menu.product.name,
          name: menu.name,
          netWeightGrams: menu.netWeightGrams,
          unitLabel: menu.unitLabel,
          priceMinor: menu.priceMinor,
          availability: "in_stock",
          minOrderQty: menu.minOrderQty,
        };
      },
      items,
    );
    if (!quote.ok) return quote;
    return mpOk({ quote: quote.value, lines });
  }

  private lotSku(lotId: string): string {
    const row = this.db.prepare(`SELECT sku_id FROM finished_lots WHERE id = ?`).get(lotId) as { sku_id: string } | undefined;
    return row?.sku_id ?? "";
  }

  private readLots(skuId: string): LotStock[] {
    const rows = this.db
      .prepare(
        `SELECT id, released_bags, reserved_bags, on_hand_bags, pending_bags, rejected_bags,
                quarantined_bags, created_at
         FROM finished_lots
         WHERE owner_id = ? AND sku_id = ? AND quality_status = 'released'
         ORDER BY created_at, id`,
      )
      .all(this.scope.ownerId, skuId) as Array<LotStock & {
      released_bags: number;
      reserved_bags: number;
      on_hand_bags: number;
      pending_bags: number;
      rejected_bags: number;
      quarantined_bags: number;
      created_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      releasedBags: row.released_bags,
      reservedBags: row.reserved_bags,
      onHandBags: row.on_hand_bags,
      pendingBags: row.pending_bags,
      rejectedBags: row.rejected_bags,
      quarantinedBags: row.quarantined_bags,
      createdAt: row.created_at,
    }));
  }

  private persistLots(lots: readonly LotStock[]): MpResult<true> {
    const now = new Date(this.now()).toISOString();
    for (const lot of lots) {
      const result = this.db
        .prepare(
          `UPDATE finished_lots
           SET on_hand_bags = ?, pending_bags = ?, released_bags = ?, rejected_bags = ?,
               quarantined_bags = ?, reserved_bags = ?, updated_at = ?
           WHERE id = ? AND owner_id = ?`,
        )
        .run(
          lot.onHandBags,
          lot.pendingBags,
          lot.releasedBags,
          lot.rejectedBags,
          lot.quarantinedBags,
          lot.reservedBags,
          now,
          lot.id,
          this.scope.ownerId,
        );
      if (Number(result.changes) !== 1) return mpErr("CONFLICT", "成品批次不在当前工作室");
    }
    return mpOk(true);
  }

  private adjustLot(lotId: string, change: (lot: LotStock) => MpResult<LotStock>): MpResult<LotStock> {
    const row = this.db
      .prepare(
        `SELECT id, sku_id, released_bags, reserved_bags, on_hand_bags, pending_bags, rejected_bags,
                quarantined_bags, created_at
         FROM finished_lots WHERE id = ? AND owner_id = ?`,
      )
      .get(lotId, this.scope.ownerId) as
      | {
          id: string;
          released_bags: number;
          reserved_bags: number;
          on_hand_bags: number;
          pending_bags: number;
          rejected_bags: number;
          quarantined_bags: number;
          created_at: string;
        }
      | undefined;
    if (!row) return mpErr("NOT_FOUND", "找不到成品批次");
    const current: LotStock = {
      id: row.id,
      releasedBags: row.released_bags,
      reservedBags: row.reserved_bags,
      onHandBags: row.on_hand_bags,
      pendingBags: row.pending_bags,
      rejectedBags: row.rejected_bags,
      quarantinedBags: row.quarantined_bags,
      createdAt: row.created_at,
    };
    const next = change(current);
    if (!next.ok) return next;
    const saved = this.persistLots([next.value]);
    if (!saved.ok) return saved;
    return next;
  }

  private readOwnOrder(accountId: string, orderId: string): OrderRow | undefined {
    return this.db
      .prepare(
        `SELECT * FROM mp_orders
         WHERE id = ? AND customer_account_id = ? AND studio_id = ? AND owner_id = ?`,
      )
      .get(orderId, accountId, this.scope.studioId, this.scope.ownerId) as OrderRow | undefined;
  }

  private readStudioOrder(orderId: string): OrderRow | undefined {
    return this.db
      .prepare(`SELECT * FROM mp_orders WHERE id = ? AND studio_id = ? AND owner_id = ?`)
      .get(orderId, this.scope.studioId, this.scope.ownerId) as OrderRow | undefined;
  }

  private toPublicOrder(order: OrderRow): RetailPublicOrder {
    const items = this.db
      .prepare(
        `SELECT mp_sku_id, mp_product_id, sku_name, product_name, quantity_bags, unit_price_minor, line_total_minor
         FROM mp_order_items WHERE order_id = ? ORDER BY line_no`,
      )
      .all(order.id) as Array<{
      mp_sku_id: string;
      mp_product_id: string;
      sku_name: string;
      product_name: string;
      quantity_bags: number;
      unit_price_minor: number;
      line_total_minor: number;
    }>;
    const totals = this.orderBags(order.id);
    const cancelled = order.status === "cancelled";
    const stage = isPublicStage(order.public_stage) ? order.public_stage : "已下单";
    const headline = consumerHeadline({
      cancelled,
      publicStage: stage,
      orderedBags: totals.ordered,
      shippedBags: totals.shipped,
    });
    const address = JSON.parse(order.shipping_address_snapshot) as AddressInput;
    const pub: RetailPublicOrder = {
      id: order.id,
      code: order.code,
      externalStatus: headline,
      publicStage: stage,
      stages: stageTrack(stage),
      paymentStatus: "offline_pending",
      paymentStatusLabel: `未付款 · ${headline}`,
      items: items.map((item) => ({
        skuId: item.mp_sku_id,
        productId: item.mp_product_id,
        name: item.sku_name,
        productName: item.product_name,
        quantity: item.quantity_bags,
        unitPriceMinor: item.unit_price_minor,
        unitPriceText: formatCnyMinor(item.unit_price_minor),
        lineTotalMinor: item.line_total_minor,
        lineTotalText: formatCnyMinor(item.line_total_minor),
      })),
      subtotalMinor: order.subtotal_minor,
      subtotalText: formatCnyMinor(order.subtotal_minor),
      shippingFeeMinor: order.shipping_fee_minor,
      shippingFeeText: formatCnyMinor(order.shipping_fee_minor),
      totalMinor: order.total_minor,
      totalText: formatCnyMinor(order.total_minor),
      address,
      guidance: REST_GUIDANCE,
      createdAt: order.created_at,
      timeline: this.timeline(order),
      persistence: "studio-ledger",
    };
    if (order.buyer_note) pub.buyerNote = order.buyer_note;
    return pub;
  }

  private timeline(order: OrderRow): Array<{ at: string; label: string }> {
    const events = [{ at: order.created_at, label: "已下单" }];
    const shipments = this.db
      .prepare(`SELECT status, shipped_at, delivered_at FROM mp_shipments WHERE order_id = ? ORDER BY created_at`)
      .all(order.id) as Array<{ status: string; shipped_at: string | null; delivered_at: string | null }>;
    for (const shipment of shipments) {
      if (shipment.shipped_at) events.push({ at: shipment.shipped_at, label: "已发货" });
      if (shipment.delivered_at) events.push({ at: shipment.delivered_at, label: "已送达" });
      if (shipment.status === "exception" && shipment.shipped_at) {
        events.push({ at: shipment.shipped_at, label: "物流异常" });
      }
    }
    if (order.cancelled_at) events.push({ at: order.cancelled_at, label: "已取消" });
    return events;
  }

  private consumerShipments(orderId: string): ConsumerShipment[] {
    const rows = this.db
      .prepare(
        `SELECT id, carrier_name, tracking_number, status, shipped_at
         FROM mp_shipments WHERE order_id = ? AND studio_id = ? ORDER BY created_at`,
      )
      .all(orderId, this.scope.studioId) as Array<{
      id: string;
      carrier_name: string | null;
      tracking_number: string | null;
      status: string;
      shipped_at: string | null;
    }>;
    return rows.map((row) => {
      const item: ConsumerShipment = {
        shipmentId: row.id,
        status: shipmentStatusLabel(row.status),
      };
      if (row.carrier_name) item.carrier = row.carrier_name;
      if (row.tracking_number) item.trackingNo = row.tracking_number;
      if (row.shipped_at) item.postedAt = row.shipped_at;
      return item;
    });
  }

  private orderBags(orderId: string): { ordered: number; shipped: number } {
    const ordered = this.db
      .prepare(`SELECT COALESCE(SUM(quantity_bags), 0) AS qty FROM mp_order_items WHERE order_id = ?`)
      .get(orderId) as { qty: number };
    const shipped = this.db
      .prepare(`SELECT COALESCE(SUM(fulfilled_bags), 0) AS qty FROM mp_order_reservations WHERE order_id = ?`)
      .get(orderId) as { qty: number };
    return { ordered: Number(ordered.qty), shipped: Number(shipped.qty) };
  }

  private canShip(order: OrderRow): boolean {
    if (!["confirmed", "preparing", "partially_shipped"].includes(order.status)) return false;
    return this.openReservations(order.id).some((row) => row.quantity_bags > row.fulfilled_bags);
  }

  private openReservations(orderId: string): ReservationRow[] {
    return this.db
      .prepare(
        `SELECT * FROM mp_order_reservations
         WHERE order_id = ? AND status IN ('active', 'partially_fulfilled')
         ORDER BY finished_lot_id, id`,
      )
      .all(orderId) as ReservationRow[];
  }

  private refreshFulfillment(orderId: string, now: string): void {
    const totals = this.orderBags(orderId);
    const shipments = this.db
      .prepare(`SELECT status FROM mp_shipments WHERE order_id = ?`)
      .all(orderId) as Array<{ status: string }>;
    let status = "confirmed";
    if (totals.shipped <= 0) status = "confirmed";
    else if (totals.shipped < totals.ordered) status = "partially_shipped";
    else if (shipments.length > 0 && shipments.every((row) => row.status === "delivered")) status = "completed";
    else status = "shipped";
    this.db
      .prepare(
        `UPDATE mp_orders
         SET status = ?,
             shipped_at = COALESCE(shipped_at, CASE WHEN ? > 0 THEN ? END),
             completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE completed_at END,
             updated_at = ?
         WHERE id = ? AND status != 'cancelled'`,
      )
      .run(status, totals.shipped, now, status, now, now, orderId);
  }

  private writeMovement(input: {
    lotId: string;
    movementType: string;
    direction: "in" | "out";
    quantityBags: number;
    onHand: number;
    reserved: number;
    referenceType: string;
    referenceId: string;
    notes: string;
    now: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO finished_lot_movements (
           id, owner_id, finished_lot_id, movement_type, direction, quantity_bags, quality_status,
           balance_after_on_hand, balance_after_reserved, reference_type, reference_id, notes, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'released', ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        newId("mov"),
        this.scope.ownerId,
        input.lotId,
        input.movementType,
        input.direction,
        input.quantityBags,
        input.onHand,
        input.reserved,
        input.referenceType,
        input.referenceId,
        input.notes,
        input.now,
      );
  }

  private scopeKey(accountId: string, op: string, key: string): string {
    return `retail:${this.scope.studioId}:${accountId}:${op}:${key}`;
  }

  private readIdempotency(scopeKey: string): { request_hash: string; order_id: string | null; address_id: string | null; shipment_id: string | null } | undefined {
    return this.db
      .prepare(`SELECT request_hash, order_id, address_id, shipment_id FROM mp_idempotency WHERE scope_key = ?`)
      .get(scopeKey) as
      | { request_hash: string; order_id: string | null; address_id: string | null; shipment_id: string | null }
      | undefined;
  }

  private writeIdempotency(
    scopeKey: string,
    hash: string,
    ids: { orderId?: string; addressId?: string; shipmentId?: string },
  ): void {
    this.db
      .prepare(
        `INSERT INTO mp_idempotency (scope_key, request_hash, order_id, address_id, shipment_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        scopeKey,
        hash,
        ids.orderId ?? null,
        ids.addressId ?? null,
        ids.shipmentId ?? null,
        new Date(this.now()).toISOString(),
      );
  }

  private allow(bucket: string, limit: number, windowMs: number): boolean {
    if (!this.rateLimit) return true;
    const now = this.now();
    const prev = (this.hits.get(bucket) ?? []).filter((ts) => now - ts < windowMs);
    if (prev.length >= limit) {
      this.hits.set(bucket, prev);
      return false;
    }
    prev.push(now);
    this.hits.set(bucket, prev);
    return true;
  }
}

type ReservationRow = {
  id: string;
  order_item_id: string;
  finished_lot_id: string;
  quantity_bags: number;
  fulfilled_bags: number;
  status: string;
};

let testLedger: RetailLedger | undefined;
let fileLedger: RetailLedger | undefined;

export function getRetailLedger(): RetailLedger {
  if (process.env.VITEST || process.env.NODE_ENV === "test") {
    if (!testLedger) {
      testLedger = new RetailLedger(openMemoryDatabase(), LOCAL_RETAIL_SCOPE, { rateLimit: false });
    }
    return testLedger;
  }
  if (!fileLedger) fileLedger = new RetailLedger(getDb(), LOCAL_RETAIL_SCOPE);
  return fileLedger;
}

export function resetRetailLedgerForTests(): void {
  testLedger = undefined;
}

function ensureRetailSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mp_storefronts (
      id TEXT PRIMARY KEY,
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      wechat_app_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mp_customer_accounts (
      id TEXT PRIMARY KEY,
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      storefront_id TEXT NOT NULL REFERENCES mp_storefronts(id),
      kind TEXT NOT NULL DEFAULT 'consumer',
      wx_openid TEXT,
      wx_unionid TEXT,
      preview_subject TEXT,
      nickname TEXT,
      b2b_status TEXT NOT NULL DEFAULT 'none',
      created_at TEXT NOT NULL,
      disabled_at TEXT,
      CHECK (wx_openid IS NOT NULL OR preview_subject IS NOT NULL)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS mp_customer_accounts_wx_idx
      ON mp_customer_accounts (storefront_id, wx_openid) WHERE wx_openid IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS mp_customer_accounts_preview_idx
      ON mp_customer_accounts (storefront_id, preview_subject) WHERE preview_subject IS NOT NULL;
    CREATE TABLE IF NOT EXISTS mp_customer_sessions (
      token_hash TEXT PRIMARY KEY,
      refresh_hash TEXT NOT NULL UNIQUE,
      account_id TEXT NOT NULL REFERENCES mp_customer_accounts(id),
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      storefront_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      refresh_expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS mp_customer_addresses (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES mp_customer_accounts(id),
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      province TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      detail TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS mp_customer_addresses_one_default
      ON mp_customer_addresses (account_id) WHERE is_default = 1;
    CREATE TABLE IF NOT EXISTS mp_idempotency (
      scope_key TEXT PRIMARY KEY,
      request_hash TEXT NOT NULL,
      order_id TEXT,
      address_id TEXT,
      shipment_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mp_menu_offers (
      storefront_id TEXT NOT NULL REFERENCES mp_storefronts(id),
      mp_product_id TEXT NOT NULL,
      offered INTEGER NOT NULL,
      PRIMARY KEY (storefront_id, mp_product_id)
    );
    CREATE TABLE IF NOT EXISTS mp_catalog_skus (
      id TEXT PRIMARY KEY,
      storefront_id TEXT NOT NULL,
      mp_sku_id TEXT NOT NULL,
      mp_product_id TEXT NOT NULL,
      internal_product_id TEXT NOT NULL,
      internal_sku_id TEXT NOT NULL REFERENCES skus(id),
      product_name_snapshot TEXT NOT NULL,
      sku_name_snapshot TEXT NOT NULL,
      net_weight_grams INTEGER NOT NULL,
      unit_label TEXT NOT NULL,
      price_minor INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (storefront_id, mp_sku_id)
    );
    CREATE TABLE IF NOT EXISTS mp_orders (
      id TEXT PRIMARY KEY,
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      storefront_id TEXT NOT NULL,
      customer_account_id TEXT NOT NULL REFERENCES mp_customer_accounts(id),
      code TEXT NOT NULL,
      status TEXT NOT NULL,
      public_stage TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'offline_pending',
      shipping_address_snapshot TEXT NOT NULL,
      buyer_note TEXT NOT NULL DEFAULT '',
      subtotal_minor INTEGER NOT NULL,
      shipping_fee_minor INTEGER NOT NULL DEFAULT 0,
      total_minor INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      confirmed_at TEXT,
      cancelled_at TEXT,
      shipped_at TEXT,
      completed_at TEXT,
      UNIQUE (studio_id, code)
    );
    CREATE TABLE IF NOT EXISTS mp_order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES mp_orders(id),
      line_no INTEGER NOT NULL,
      mp_catalog_sku_id TEXT NOT NULL,
      internal_sku_id TEXT NOT NULL,
      mp_sku_id TEXT NOT NULL,
      mp_product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      sku_name TEXT NOT NULL,
      net_weight_grams INTEGER NOT NULL,
      quantity_bags INTEGER NOT NULL,
      unit_price_minor INTEGER NOT NULL,
      line_total_minor INTEGER NOT NULL,
      UNIQUE (order_id, line_no)
    );
    CREATE TABLE IF NOT EXISTS mp_order_reservations (
      id TEXT PRIMARY KEY,
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      order_id TEXT NOT NULL REFERENCES mp_orders(id),
      order_item_id TEXT NOT NULL REFERENCES mp_order_items(id),
      finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id),
      quantity_bags INTEGER NOT NULL,
      fulfilled_bags INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mp_shipments (
      id TEXT PRIMARY KEY,
      studio_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      order_id TEXT NOT NULL REFERENCES mp_orders(id),
      code TEXT NOT NULL,
      carrier_name TEXT,
      tracking_number TEXT,
      status TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      shipped_at TEXT,
      delivered_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (order_id, idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS mp_shipment_lines (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL,
      order_item_id TEXT NOT NULL,
      reservation_id TEXT NOT NULL,
      finished_lot_id TEXT NOT NULL,
      quantity_bags INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mp_shipment_events (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES mp_shipments(id),
      status TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

function snapshotAddress(address: StoredAddress): AddressInput {
  return {
    name: address.name,
    phone: address.phone,
    province: address.province,
    city: address.city,
    district: address.district,
    detail: address.detail,
    isDefault: address.isDefault,
  };
}

function asRecord(body: unknown): Record<string, unknown> | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
  return body as Record<string, unknown>;
}

function optionalNickname(value: unknown): MpResult<string | null> {
  if (value === undefined || value === null || value === "") return mpOk(null);
  if (typeof value !== "string") return mpErr("INVALID_INPUT", "昵称不正确");
  const nickname = value.trim();
  if (nickname.length > 32) return mpErr("INVALID_INPUT", "昵称过长");
  return mpOk(nickname || null);
}

function noteOf(value: unknown): MpResult<string> {
  if (value === undefined || value === null || value === "") return mpOk("");
  if (typeof value !== "string") return mpErr("INVALID_INPUT", "备注不正确");
  const note = value.trim();
  if (note.length > 120) return mpErr("INVALID_INPUT", "备注过长");
  return mpOk(note);
}

function requiredText(value: unknown, label: string, max: number): MpResult<string> {
  if (typeof value !== "string" || !value.trim()) return mpErr("INVALID_INPUT", `请填写${label}`);
  const text = value.trim();
  if (text.length > max) return mpErr("INVALID_INPUT", `${label}过长`);
  return mpOk(text);
}

function parseShipLines(value: unknown): MpResult<"all" | Array<{ reservationId: string; quantityBags: number }>> {
  if (value === undefined || value === null) return mpOk("all");
  if (!Array.isArray(value) || value.length === 0) return mpErr("INVALID_INPUT", "发货至少一行");
  const lines: Array<{ reservationId: string; quantityBags: number }> = [];
  for (const raw of value) {
    const row = asRecord(raw);
    if (!row || typeof row.reservationId !== "string" || !row.reservationId) {
      return mpErr("INVALID_INPUT", "发货行缺少预留");
    }
    if (typeof row.quantityBags !== "number" || !Number.isInteger(row.quantityBags) || row.quantityBags <= 0) {
      return mpErr("INVALID_INPUT", "出库袋数须为正整数");
    }
    lines.push({ reservationId: row.reservationId, quantityBags: row.quantityBags });
  }
  return mpOk(lines);
}

function bearer(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)/i.exec(header.trim());
  return match?.[1] ?? null;
}

function orderCode(now: number): string {
  const date = new Date(now);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `MP${y}${m}${d}${randomBytes(2).toString("hex").toUpperCase()}`;
}

function clampLimit(raw: string | undefined): number {
  const parsed = raw ? Number(raw) : 20;
  if (!Number.isInteger(parsed) || parsed < 1) return 20;
  return Math.min(parsed, 50);
}

function decodeCursor(raw: string | undefined): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) return 0;
  return parsed;
}

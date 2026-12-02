import { randomBytes } from "node:crypto";
import { parseAddressInput, parseIdempotencyKey, type AddressInput } from "@/domain/mp/address";
import { consumerMayReadStudioMembers } from "@/domain/mp/access";
import {
  MENU_LABEL,
  MENU_PRODUCTS,
  findMenuProduct,
  findMenuSku,
  toPublicCatalogItem,
  toPublicProductDetail,
  type PublicCatalogItem,
  type PublicProductDetail,
} from "@/domain/mp/menu-catalog";
import { hashAddressWrite, hashCancel, hashOrderCreate } from "@/domain/mp/hash";
import { menuHomeContent } from "@/domain/mp/home-copy";
import { customerHeadline, isPublicStage, nextPublicStage, stageTrack, type PublicStage } from "@/domain/mp/stages";
import { formatCnyMinor } from "@/domain/mp/money";
import { REST_GUIDANCE } from "@/domain/mp/menu-catalog";
import {
  assertExpectedTotal,
  parseOrderItems,
  quoteFromCatalog,
  type CatalogSku,
  type PriceQuote,
} from "@/domain/mp/pricing";
import { mpErr, mpOk, type MpResult, type PaymentStatus } from "@/domain/mp/types";
import {
  exchangeWechatCode,
  normalizePreviewSubject,
  previewAuthAllowed,
  type WxLoginEnv,
} from "@/domain/mp/wx-login";
import {
  MpPreviewStore,
  newId,
  type AddressRecord,
  type ConsumerAccount,
  type OrderRecord,
} from "./store";

export type PublicAccount = {
  id: string;
  kind: "consumer";
  b2bStatus: "none";
  nickname: string | null;
  preview: boolean;
};

export type LoginValue = {
  session: string;
  expiresAt: string;
  refreshToken: string;
  previewAuth: boolean;
  account: PublicAccount;
};

/**
 * 预览网关：官方价目 + 本地预览订单。不连接 Supabase，不创建 auth.users。
 * 单例可把状态写到 .data，供 Web、平板和小程序共享；不写托管库。
 */
export class MpGateway {
  constructor(readonly store = new MpPreviewStore()) {}

  static create(store = new MpPreviewStore()): MpGateway {
    return new MpGateway(store);
  }

  previewLogin(body: unknown, env: { NODE_ENV?: string; MP_PREVIEW_AUTH?: string }, ip: string): MpResult<LoginValue> {
    if (!previewAuthAllowed(env)) {
      return mpErr("NOT_FOUND", "预览登录未开启");
    }
    if (!this.store.allow(`login:${ip}`, 10, 60_000)) {
      return mpErr("RATE_LIMITED", "登录过于频繁，请稍后再试");
    }
    const raw = asRecord(body);
    const subject = normalizePreviewSubject(raw?.previewSubject);
    if (!subject.ok) return subject;
    if (!this.store.allow(`login:${subject.value}`, 10, 60_000)) {
      return mpErr("RATE_LIMITED", "登录过于频繁，请稍后再试");
    }
    let account = [...this.store.accounts.values()].find(
      (item) => item.previewSubject === subject.value,
    );
    const nickname = optionalNickname(raw?.nickname);
    if (!nickname.ok) return nickname;
    if (!account) {
      account = {
        id: newId("cus"),
        kind: "consumer",
        b2bStatus: "none",
        nickname: nickname.value,
        previewSubject: subject.value,
        createdAt: new Date(this.store.clock()).toISOString(),
      };
      this.store.accounts.set(account.id, account);
    } else if (nickname.value) {
      account.nickname = nickname.value;
    }
    return mpOk(this.loginValue(account, true));
  }

  async wxLogin(body: unknown, env: WxLoginEnv, ip: string, fetchImpl?: typeof fetch): Promise<MpResult<LoginValue>> {
    if (!this.store.allow(`wx:${ip}`, 10, 60_000)) {
      return mpErr("RATE_LIMITED", "登录过于频繁，请稍后再试");
    }
    const code = asRecord(body)?.code;
    if (typeof code !== "string") return mpErr("WX_LOGIN_FAILED", "缺少 wx.login 返回的 code");
    const identity = await exchangeWechatCode(code, env, fetchImpl);
    if (!identity.ok) return identity;
    let account = [...this.store.accounts.values()].find(
      (item) => item.wxOpenid === identity.value.openid,
    );
    if (!account) {
      account = {
        id: newId("cus"),
        kind: "consumer",
        b2bStatus: "none",
        nickname: null,
        wxOpenid: identity.value.openid,
        sessionKey: identity.value.sessionKey,
        createdAt: new Date(this.store.clock()).toISOString(),
      };
      this.store.accounts.set(account.id, account);
    } else {
      account.sessionKey = identity.value.sessionKey;
    }
    return mpOk(this.loginValue(account, false));
  }

  refresh(body: unknown): MpResult<LoginValue> {
    const token = asRecord(body)?.refreshToken;
    if (typeof token !== "string" || !token.startsWith("mpr_")) {
      return mpErr("SESSION_EXPIRED", "刷新令牌无效");
    }
    const current = this.store.rotate(token);
    if (!current) return mpErr("SESSION_EXPIRED", "刷新令牌无效");
    const account = this.store.accounts.get(current.accountId);
    if (!account) return mpErr("SESSION_EXPIRED", "账号不存在");
    return mpOk(this.loginValue(account, Boolean(account.previewSubject)));
  }

  logout(authorization: string | null): MpResult<{ revoked: true }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const token = bearer(authorization);
    if (token) this.store.revokeToken(token);
    return mpOk({ revoked: true });
  }

  me(authorization: string | null): MpResult<{ account: PublicAccount }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    return mpOk({ account: toPublicAccount(account.value) });
  }

  /** 消费者身份没有工作室成员读取能力。 */
  studioMembers(): MpResult<never> {
    consumerMayReadStudioMembers();
    return mpErr("FORBIDDEN", "消费者身份不能查看工作室成员");
  }

  home() {
    return mpOk(menuHomeContent(this.visibleProducts()));
  }

  catalog(query: { category?: string; q?: string; cursor?: string; limit?: string }): MpResult<{
    menuLabel: typeof MENU_LABEL;
    items: PublicCatalogItem[];
    nextCursor: string | null;
  }> {
    const limit = clampLimit(query.limit);
    const offset = decodeCursor(query.cursor);
    const q = query.q?.trim().toLowerCase();
    const filtered = this.visibleProducts().filter((product) => {
      if (!q) return true;
      return `${product.name} ${product.nameEn}`.toLowerCase().includes(q);
    }).map(toPublicCatalogItem);
    const items = filtered.slice(offset, offset + limit);
    const next = offset + limit < filtered.length ? String(offset + limit) : null;
    return mpOk({ menuLabel: MENU_LABEL, items, nextCursor: next });
  }

  product(productId: string): MpResult<{ menuLabel: typeof MENU_LABEL; product: PublicProductDetail }> {
    const product = findMenuProduct(productId);
    if (!product || !this.store.isOffered(productId)) return mpErr("NOT_FOUND", "找不到商品");
    return mpOk({
      menuLabel: MENU_LABEL,
      product: toPublicProductDetail(product),
    });
  }

  merchantCatalog() {
    return {
      menuLabel: MENU_LABEL,
      items: MENU_PRODUCTS.map((product) => ({
        ...toPublicCatalogItem(product),
        offered: this.store.isOffered(product.productId),
      })),
    };
  }

  merchantSetOffered(productId: string, offered: boolean): MpResult<{ productId: string; offered: boolean }> {
    if (!findMenuProduct(productId)) return mpErr("NOT_FOUND", "价目上没有这个品种");
    this.store.offered.set(productId, offered);
    this.store.touch();
    return mpOk({ productId, offered });
  }

  merchantOrders() {
    return {
      items: [...this.store.orders.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(toMerchantOrder),
    };
  }

  merchantAdvance(orderId: string, stage: unknown): MpResult<{ order: MerchantOrder }> {
    const order = this.store.orders.get(orderId);
    if (!order || order.status === "cancelled") return mpErr("NOT_FOUND", "找不到可推进的订单");
    if (!isPublicStage(stage)) return mpErr("INVALID_INPUT", "进度阶段不正确");
    const expected = nextPublicStage(order.publicStage);
    if (stage !== expected) {
      return mpErr("CONFLICT", expected ? `只能推进到${expected}` : "已经是最后阶段");
    }
    order.publicStage = stage;
    this.store.touch();
    return mpOk({ order: toMerchantOrder(order) });
  }

  listAddresses(authorization: string | null): MpResult<{ items: PublicAddress[] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const items = [...this.store.addresses.values()]
      .filter((item) => item.accountId === account.value.id)
      .map(toPublicAddress);
    return mpOk({ items });
  }

  createAddress(authorization: string | null, body: unknown, idempotencyHeader: string | null): MpResult<{ address: PublicAddress; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const parsed = parseAddressInput(body);
    if (!parsed.ok) return parsed;
    const scope = idemScope(account.value.id, "address.create", key.value);
    const hash = hashAddressWrite({ op: "address.create", ...parsed.value });
    const previous = this.store.idempotency.get(scope);
    if (previous) {
      if (previous.hash !== hash || !previous.addressId) {
        return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的地址内容");
      }
      const existing = this.store.addresses.get(previous.addressId);
      if (!existing || existing.accountId !== account.value.id) {
        return mpErr("NOT_FOUND", "找不到地址");
      }
      return mpOk({ address: toPublicAddress(existing), idempotent: true });
    }
    const address = this.insertAddress(account.value.id, parsed.value);
    this.store.idempotency.set(scope, { hash, addressId: address.id });
    this.store.touch();
    return mpOk({ address: toPublicAddress(address), idempotent: false });
  }

  updateAddress(
    authorization: string | null,
    addressId: string,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<{ address: PublicAddress; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const parsed = parseAddressInput(body);
    if (!parsed.ok) return parsed;
    const scope = idemScope(account.value.id, "address.update", key.value);
    const hash = hashAddressWrite({ op: "address.update", addressId, ...parsed.value });
    const previous = this.store.idempotency.get(scope);
    if (previous) {
      if (previous.hash !== hash) return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的地址内容");
      const existing = this.ownAddress(account.value.id, addressId);
      if (!existing) return mpErr("NOT_FOUND", "找不到地址");
      return mpOk({ address: toPublicAddress(existing), idempotent: true });
    }
    const existing = this.ownAddress(account.value.id, addressId);
    if (!existing) return mpErr("NOT_FOUND", "找不到地址");
    existing.name = parsed.value.name;
    existing.phone = parsed.value.phone;
    existing.province = parsed.value.province;
    existing.city = parsed.value.city;
    existing.district = parsed.value.district;
    existing.detail = parsed.value.detail;
    existing.isDefault = parsed.value.isDefault;
    if (parsed.value.isDefault) this.clearDefault(account.value.id, existing.id);
    this.store.idempotency.set(scope, { hash, addressId: existing.id });
    this.store.touch();
    return mpOk({ address: toPublicAddress(existing), idempotent: false });
  }

  deleteAddress(authorization: string | null, addressId: string): MpResult<{ deleted: true }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const existing = this.ownAddress(account.value.id, addressId);
    if (!existing) return mpErr("NOT_FOUND", "找不到地址");
    this.store.addresses.delete(existing.id);
    this.store.touch();
    return mpOk({ deleted: true });
  }

  previewOrder(authorization: string | null, body: unknown): MpResult<PreviewValue> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const built = this.buildQuote(body);
    if (!built.ok) return built;
    return mpOk({
      menuLabel: MENU_LABEL,
      persistence: "local-preview" as const,
      ...built.value.quote,
    });
  }

  createOrder(
    authorization: string | null,
    body: unknown,
    idempotencyHeader: string | null,
  ): MpResult<CreateOrderValue> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    if (!this.store.allow(`order:${account.value.id}`, 5, 60_000)) {
      return mpErr("RATE_LIMITED", "下单过于频繁，请稍后再试");
    }
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const built = this.buildQuote(body);
    if (!built.ok) return built;
    const raw = asRecord(body);
    if (!built.value.addressId) return mpErr("ADDRESS_REQUIRED", "请先选择收货地址");
    const buyerNote = noteOf(raw?.buyerNote);
    if (!buyerNote.ok) return buyerNote;
    const expectedRaw = raw?.expectedTotalMinor;
    if (typeof expectedRaw !== "number" || !Number.isInteger(expectedRaw)) {
      return mpErr("INVALID_INPUT", "请携带服务端试算的 expectedTotalMinor");
    }
    const hash = hashOrderCreate({
      items: built.value.items,
      addressId: built.value.addressId,
      buyerNote: buyerNote.value,
      expectedTotalMinor: expectedRaw,
    });
    const scope = idemScope(account.value.id, "order.create", key.value);
    const previous = this.store.idempotency.get(scope);
    if (previous) {
      if (previous.hash !== hash || !previous.orderId) {
        return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的订单内容");
      }
      const existing = this.store.orders.get(previous.orderId);
      if (!existing || existing.accountId !== account.value.id) return mpErr("NOT_FOUND", "找不到订单");
      return mpOk({
        order: toPublicOrder(existing),
        idempotent: true,
        persistence: "local-preview" as const,
      });
    }
    const expected = assertExpectedTotal(built.value.quote, expectedRaw);
    if (!expected.ok) return expected;
    if (!built.value.quote.sellable) {
      return mpErr("PRODUCT_UNAVAILABLE", "有商品缺货，无法提交");
    }
    const address = this.ownAddress(account.value.id, built.value.addressId);
    if (!address) return mpErr("ADDRESS_REQUIRED", "请先选择收货地址");
    const createdAt = new Date(this.store.clock()).toISOString();
    const order: OrderRecord = {
      id: newId("ord"),
      code: orderCode(this.store.clock()),
      accountId: account.value.id,
      status: "draft",
      channel: "miniprogram",
      paymentStatus: "offline_pending",
      publicStage: "已下单",
      lines: built.value.quote.lines,
      address: snapshotAddress(address),
      buyerNote: buyerNote.value,
      subtotalMinor: built.value.quote.subtotalMinor,
      shippingFeeMinor: built.value.quote.shippingFeeMinor,
      totalMinor: built.value.quote.totalMinor,
      createdAt,
    };
    this.store.orders.set(order.id, order);
    this.store.idempotency.set(scope, { hash, orderId: order.id });
    this.store.touch();
    return mpOk({
      order: toPublicOrder(order),
      idempotent: false,
      persistence: "local-preview" as const,
    });
  }

  listOrders(authorization: string | null, status: string | null): MpResult<{ items: PublicOrder[] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const items = [...this.store.orders.values()]
      .filter((order) => order.accountId === account.value.id)
      .filter((order) => !status || toPublicOrder(order).externalStatus === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toPublicOrder);
    return mpOk({ items });
  }

  getOrder(authorization: string | null, orderId: string): MpResult<{ order: PublicOrder }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const order = this.store.orders.get(orderId);
    if (!order || order.accountId !== account.value.id) return mpErr("NOT_FOUND", "找不到订单");
    return mpOk({ order: toPublicOrder(order) });
  }

  cancelOrder(
    authorization: string | null,
    orderId: string,
    idempotencyHeader: string | null,
  ): MpResult<{ order: PublicOrder; idempotent: boolean }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const key = parseIdempotencyKey(idempotencyHeader);
    if (!key.ok) return key;
    const order = this.store.orders.get(orderId);
    if (!order || order.accountId !== account.value.id) return mpErr("NOT_FOUND", "找不到订单");
    const scope = idemScope(account.value.id, "order.cancel", key.value);
    const hash = hashCancel(orderId);
    const previous = this.store.idempotency.get(scope);
    if (previous) {
      if (previous.hash !== hash || previous.orderId !== order.id) {
        return mpErr("IDEMPOTENCY_MISMATCH", "同一个幂等键对应了不同的取消请求");
      }
      return mpOk({ order: toPublicOrder(order), idempotent: true });
    }
    if (order.publicStage !== "已下单") {
      return mpErr("CONFLICT", "商家已接单，不能取消");
    }
    order.status = "cancelled";
    order.cancelledAt = new Date(this.store.clock()).toISOString();
    this.store.idempotency.set(scope, { hash, orderId: order.id });
    this.store.touch();
    return mpOk({ order: toPublicOrder(order), idempotent: false });
  }

  shipments(authorization: string | null, orderId: string): MpResult<{ items: [] }> {
    const account = this.requireAccount(authorization);
    if (!account.ok) return account;
    const order = this.store.orders.get(orderId);
    if (!order || order.accountId !== account.value.id) return mpErr("NOT_FOUND", "找不到订单");
    return mpOk({ items: [] });
  }

  private buildQuote(body: unknown): MpResult<{ quote: PriceQuote; items: Array<{ skuId: string; quantity: number }>; addressId: string }> {
    const raw = asRecord(body);
    const items = parseOrderItems(raw?.items);
    if (!items.ok) return items;
    const quote = quoteFromCatalog((skuId) => this.skuForSale(skuId), items.value);
    if (!quote.ok) return quote;
    const addressId = raw?.addressId;
    if (addressId !== undefined && addressId !== null && typeof addressId !== "string") {
      return mpErr("INVALID_INPUT", "地址不正确");
    }
    return mpOk({
      quote: quote.value,
      items: items.value,
      addressId: typeof addressId === "string" ? addressId : "",
    });
  }

  private insertAddress(accountId: string, input: AddressInput): AddressRecord {
    const record: AddressRecord = { id: newId("addr"), accountId, ...input };
    if (record.isDefault || ![...this.store.addresses.values()].some((item) => item.accountId === accountId)) {
      record.isDefault = true;
      this.clearDefault(accountId, record.id);
    }
    this.store.addresses.set(record.id, record);
    return record;
  }

  private clearDefault(accountId: string, keepId: string): void {
    for (const item of this.store.addresses.values()) {
      if (item.accountId === accountId && item.id !== keepId) item.isDefault = false;
    }
  }

  private ownAddress(accountId: string, addressId: string): AddressRecord | undefined {
    const address = this.store.addresses.get(addressId);
    if (!address || address.accountId !== accountId) return undefined;
    return address;
  }

  private visibleProducts() {
    return MENU_PRODUCTS.filter((product) => this.store.isOffered(product.productId));
  }

  private skuForSale(skuId: string): CatalogSku | undefined {
    const found = findMenuSku(skuId);
    if (!found || !this.store.isOffered(found.product.productId)) return undefined;
    return {
      skuId: found.skuId,
      productId: found.product.productId,
      productName: found.product.name,
      name: found.name,
      netWeightGrams: found.netWeightGrams,
      unitLabel: found.unitLabel,
      priceMinor: found.priceMinor,
      availability: "in_stock",
      minOrderQty: found.minOrderQty,
    };
  }

  private requireAccount(authorization: string | null): MpResult<ConsumerAccount> {
    const token = bearer(authorization);
    if (!token || !token.startsWith("mps_")) return mpErr("UNAUTHENTICATED", "请先登录");
    const session = this.store.readSession(token);
    if (!session || session.revoked) return mpErr("UNAUTHENTICATED", "请先登录");
    if (session.expiresAt <= this.store.clock()) return mpErr("SESSION_EXPIRED", "登录已过期，请重新登录");
    const account = this.store.accounts.get(session.accountId);
    if (!account) return mpErr("UNAUTHENTICATED", "请先登录");
    return mpOk(account);
  }

  private loginValue(account: ConsumerAccount, previewAuth: boolean): LoginValue {
    const issued = this.store.issueSession(account.id);
    return { ...issued, previewAuth, account: toPublicAccount(account) };
  }
}

export type PublicAddress = {
  id: string;
  name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
};

export type PublicOrder = {
  id: string;
  code: string;
  externalStatus: string;
  publicStage: PublicStage;
  stages: Array<{ label: PublicStage; reached: boolean }>;
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  items: Array<Omit<OrderRecord["lines"][number], "availability">>;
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
  persistence: "local-preview";
};

export type MerchantOrder = PublicOrder & { accountId: string };

export type PreviewValue = PriceQuote & {
  menuLabel: typeof MENU_LABEL;
  persistence: "local-preview";
};

export type CreateOrderValue = {
  order: PublicOrder;
  idempotent: boolean;
  persistence: "local-preview";
};

function toPublicAccount(account: ConsumerAccount): PublicAccount {
  return {
    id: account.id,
    kind: "consumer",
    b2bStatus: "none",
    nickname: account.nickname,
    preview: Boolean(account.previewSubject),
  };
}

function toPublicAddress(address: AddressRecord): PublicAddress {
  return {
    id: address.id,
    name: address.name,
    phone: address.phone,
    province: address.province,
    city: address.city,
    district: address.district,
    detail: address.detail,
    isDefault: address.isDefault,
  };
}

function toPublicOrder(order: OrderRecord): PublicOrder {
  const cancelled = order.status === "cancelled";
  const headline = customerHeadline(order.publicStage, cancelled);
  const pub: PublicOrder = {
    id: order.id,
    code: order.code,
    externalStatus: headline,
    publicStage: order.publicStage,
    stages: stageTrack(order.publicStage),
    paymentStatus: order.paymentStatus,
    paymentStatusLabel: `未付款 · ${headline}`,
    items: order.lines.map((line) => ({
      skuId: line.skuId,
      productId: line.productId,
      name: line.name,
      productName: line.productName,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      unitPriceText: line.unitPriceText,
      lineTotalMinor: line.lineTotalMinor,
      lineTotalText: line.lineTotalText,
    })),
    subtotalMinor: order.subtotalMinor,
    subtotalText: formatCnyMinor(order.subtotalMinor),
    shippingFeeMinor: order.shippingFeeMinor,
    shippingFeeText: formatCnyMinor(order.shippingFeeMinor),
    totalMinor: order.totalMinor,
    totalText: formatCnyMinor(order.totalMinor),
    address: order.address,
    guidance: REST_GUIDANCE,
    createdAt: order.createdAt,
    timeline: orderTimeline(order),
    persistence: "local-preview",
  };
  if (order.buyerNote) pub.buyerNote = order.buyerNote;
  return pub;
}

function toMerchantOrder(order: OrderRecord): MerchantOrder {
  return { ...toPublicOrder(order), accountId: order.accountId };
}

function orderTimeline(order: OrderRecord): Array<{ at: string; label: string }> {
  const events = [{ at: order.createdAt, label: "已下单" }];
  if (order.cancelledAt) events.push({ at: order.cancelledAt, label: "已取消" });
  return events;
}

function snapshotAddress(address: AddressRecord): AddressInput {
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

function idemScope(accountId: string, op: string, key: string): string {
  return `mp-preview:${op}:${accountId}:${key}`;
}

function orderCode(now: number): string {
  const date = new Date(now);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `MP${y}${m}${d}${randomBytes(2).toString("hex").toUpperCase()}`;
}

function bearer(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)/i.exec(header.trim());
  return match?.[1] ?? null;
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

export type ConsumerScope = { accountId: string; storefrontId: string; studioId: string; ownerId: string };
export type GatewayData = {
  rows<T>(table: string, select: string, filters: Record<string, string>, limit?: number): Promise<T[]>;
  rpc<T>(name: string, parameters: Record<string, unknown>): Promise<T>;
};
type Address = { id: string; name: string; phone: string; province: string; city: string; district: string; detail: string; is_default: boolean };
type QuoteSku = { sku_id: string; product_id: string; product_name: string; sku_name: string; price_minor: number; stock_key: string; available_bags: number };
type Line = { skuId: string; quantity: number };
type OrderLine = {
  mp_sku_id_snapshot: string; product_id_snapshot: string; product_name_snapshot: string;
  sku_name_snapshot: string; quantity_bags: number; unit_price_minor: number; line_total_minor: number;
};
type OrderRow = {
  id: string; code: string; status: string; buyer_note: string; shipping_address_snapshot: Omit<Address, "id" | "is_default">;
  subtotal_minor: number; shipping_fee_minor: number; total_minor: number; created_at: string;
  confirmed_at: string | null; shipped_at: string | null; cancelled_at: string | null; mp_order_items: OrderLine[];
};

const idFormat = /^[A-Za-z0-9_-]{1,96}$/;
const orderFields = "id,code,status,buyer_note,shipping_address_snapshot,subtotal_minor,shipping_fee_minor,total_minor,created_at,confirmed_at,shipped_at,cancelled_at,mp_order_items(mp_sku_id_snapshot,product_id_snapshot,product_name_snapshot,sku_name_snapshot,quantity_bags,unit_price_minor,line_total_minor)";
const addressFields = "id,name,phone,province,city,district,detail,is_default";
const noStore = { "Cache-Control": "no-store" };

class CommerceError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) { super(message); }
}

const failures: Record<string, [number, string]> = {
  INVALID_INPUT: [400, "请核对收货地址、商品和数量"],
  NOT_FOUND: [404, "找不到记录"],
  ADDRESS_REQUIRED: [422, "请填写当前账户的收货地址"],
  PRICE_CHANGED: [409, "价格已变化，请重新确认报价"],
  IDEMPOTENCY_MISMATCH: [409, "本次重试与原请求不一致"],
  PRODUCT_UNAVAILABLE: [422, "商品未上架"],
  INSUFFICIENT_STOCK: [422, "库存不足，请调整数量"],
  CONFLICT: [409, "当前订单状态无法执行此操作"],
};

function reject(code: keyof typeof failures): never {
  const [status, message] = failures[code];
  throw new CommerceError(code, status, message);
}

function ok(value: unknown, status = 200) {
  return Response.json({ ok: true, value }, { status, headers: noStore });
}

function money(minor: number) { return `¥${(minor / 100).toFixed(2)}`; }

const stages = ["已下单", "已接单", "排单烘焙"] as const;

function publicOrder(row: OrderRow) {
  const cancelled = row.status === "cancelled";
  const stage = row.status === "preparing" || row.shipped_at ? stages[2] : row.confirmed_at ? stages[1] : stages[0];
  const externalStatus = cancelled ? "已取消" :
    ({ shipped: "已发货", partially_shipped: "部分发货", completed: "已完成", awaiting_confirmation: "待商家确认" } as Record<string, string>)[row.status] ?? stage;
  const { name, phone, province, city, district, detail } = row.shipping_address_snapshot;
  return {
    id: row.id, code: row.code, externalStatus, publicStage: stage,
    stages: stages.map((label, i) => ({ label, reached: i <= stages.indexOf(stage) })),
    paymentStatus: "offline_pending", paymentStatusLabel: `未付款 · ${externalStatus}`,
    items: row.mp_order_items.map((line) => ({
      skuId: line.mp_sku_id_snapshot, productId: line.product_id_snapshot,
      name: line.sku_name_snapshot, productName: line.product_name_snapshot, quantity: line.quantity_bags,
      unitPriceText: money(line.unit_price_minor), lineTotalText: money(line.line_total_minor),
    })),
    subtotalText: money(row.subtotal_minor), shippingFeeText: money(row.shipping_fee_minor),
    totalText: money(row.total_minor), buyerNote: row.buyer_note || undefined,
    address: { name, phone, province, city, district, detail }, createdAt: row.created_at,
    timeline: [
      { at: row.created_at, label: "已下单" },
      ...(row.confirmed_at ? [{ at: row.confirmed_at, label: "已接单" }] : []),
      ...(row.shipped_at ? [{ at: row.shipped_at, label: "已发货" }] : []),
      ...(row.cancelled_at ? [{ at: row.cancelled_at, label: "已取消" }] : []),
    ],
  };
}

function addressDto(row: Address) {
  const { is_default, ...fields } = row;
  return { ...fields, isDefault: is_default };
}

function addressInput(body: Record<string, unknown> | null): Record<string, string | boolean> {
  const result: Record<string, string> = {};
  for (const [field, limit] of Object.entries({ name: 40, phone: 11, province: 20, city: 20, district: 20, detail: 80 })) {
    const value = body?.[field];
    if (typeof value !== "string" || !value.trim() || value.trim().length > limit) reject("INVALID_INPUT");
    result[field] = value.trim();
  }
  if (!/^1[0-9]{10}$/.test(result.phone)) reject("INVALID_INPUT");
  return { ...result, isDefault: body?.isDefault === true };
}

function orderLines(value: unknown): Line[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) reject("INVALID_INPUT");
  const quantities = new Map<string, number>();
  for (const item of value) {
    if (!item || typeof item.skuId !== "string" || !idFormat.test(item.skuId) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) reject("INVALID_INPUT");
    const quantity = (quantities.get(item.skuId) ?? 0) + item.quantity;
    if (quantity > 99) reject("INVALID_INPUT");
    quantities.set(item.skuId, quantity);
  }
  return [...quantities].map(([skuId, quantity]) => ({ skuId, quantity }));
}

function idempotency(request: Request) {
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) reject("INVALID_INPUT");
  return key;
}

export function isCommerceRoute(path: string, method: string) {
  return (path === "/addresses" && ["GET", "POST"].includes(method)) ||
    (/^\/addresses\/[\w-]{1,96}$/.test(path) && ["PUT", "DELETE"].includes(method)) ||
    (path === "/orders" && ["GET", "POST"].includes(method)) ||
    (path === "/orders/preview" && method === "POST") ||
    (/^\/orders\/[\w-]{1,96}(?:\/shipments)?$/.test(path) && method === "GET") ||
    (/^\/orders\/[\w-]{1,96}\/cancel$/.test(path) && method === "POST");
}

export async function handleCommerce(
  request: Request, path: string, api: GatewayData, scope: ConsumerScope,
  readBody: (request: Request, limit?: number) => Promise<Record<string, unknown> | null>,
  hash: (input: string) => Promise<string>,
): Promise<Response> {
  const [, collection, id, action] = path.split("/");
  const method = request.method;
  const accountFilter = { account_id: `eq.${scope.accountId}` };
  const orderFilter = {
    customer_account_id: `eq.${scope.accountId}`, storefront_id: `eq.${scope.storefrontId}`,
    studio_id: `eq.${scope.studioId}`, owner_id: `eq.${scope.ownerId}`,
  };
  const addressById = async (key: string) => (await api.rows<Address>("mp_customer_addresses", addressFields, {
    ...accountFilter, id: `eq.${key}`,
  }, 1))[0];
  const orderById = async (key: string) => {
    const row = (await api.rows<OrderRow>("mp_orders", orderFields, {
      ...orderFilter, id: `eq.${key}`, "mp_order_items.order": "line_no.asc",
    }, 1))[0];
    if (!row) reject("NOT_FOUND");
    return publicOrder(row);
  };

  try {
    if (collection === "addresses") {
      if (method === "GET") {
        const rows = await api.rows<Address>("mp_customer_addresses", addressFields, {
          ...accountFilter, order: "is_default.desc,created_at.desc,id.asc",
        }, 100);
        return ok({ items: rows.map(addressDto) });
      }
      const deleting = method === "DELETE";
      const key = deleting ? await hash(`delete:${id}`) : idempotency(request);
      const payload = deleting ? null : addressInput(await readBody(request));
      const addressId = id || `addr_${(await hash(JSON.stringify([scope.accountId, key]))).slice(0, 32)}`;
      await api.rpc<string>("mp_write_customer_address", {
        p_op: deleting ? "delete" : id ? "update" : "create", p_account_id: scope.accountId, p_address_id: addressId,
        p_name: payload?.name ?? null, p_phone: payload?.phone ?? null, p_province: payload?.province ?? null,
        p_city: payload?.city ?? null, p_district: payload?.district ?? null, p_detail: payload?.detail ?? null,
        p_is_default: payload?.isDefault ?? false, p_idempotency_key: key,
        p_request_hash: await hash(JSON.stringify(payload)),
      });
      if (deleting) return ok({ deleted: true });
      const saved = await addressById(addressId);
      if (!saved) reject("NOT_FOUND");
      return ok({ address: addressDto(saved) }, id ? 200 : 201);
    }

    if (method === "GET") {
      if (!id) {
        const rows = await api.rows<OrderRow>("mp_orders", orderFields, {
          ...orderFilter, order: "created_at.desc,id.desc", "mp_order_items.order": "line_no.asc",
        }, 100);
        return ok({ items: rows.map(publicOrder) });
      }
      const order = await orderById(id);
      if (action !== "shipments") return ok({ order });
      const shipments = await api.rows<{
        id: string; code: string; carrier_name: string; tracking_number: string; status: string;
        shipped_at: string | null; delivered_at: string | null;
      }>("mp_shipments", "id,code,carrier_name,tracking_number,status,shipped_at,delivered_at", {
        order_id: `eq.${id}`, studio_id: `eq.${scope.studioId}`, owner_id: `eq.${scope.ownerId}`,
        shipped_at: "not.is.null", order: "created_at.asc,id.asc",
      }, 100);
      return ok({ items: shipments.map((row) => ({
        shipmentId: row.id, code: row.code, carrier: row.carrier_name, trackingNo: row.tracking_number,
        status: row.status, postedAt: row.shipped_at, deliveredAt: row.delivered_at,
      })) });
    }

    const tenant = { studioId: scope.studioId, ownerId: scope.ownerId, storefrontId: scope.storefrontId, accountId: scope.accountId };
    if (action === "cancel") {
      await api.rpc("mp_cancel_retail_order", {
        p_studio_id: tenant.studioId, p_owner_id: tenant.ownerId, p_account_id: tenant.accountId,
        p_order_id: id, p_idempotency_key: idempotency(request), p_request_hash: await hash(id),
      });
      return ok({ order: await orderById(id) });
    }

    const body = await readBody(request, 8192);
    const items = orderLines(body?.items);
    if (id === "preview") {
      const quoted = await api.rpc<QuoteSku[]>("mp_read_retail_quote", {
        p_storefront_id: tenant.storefrontId, p_studio_id: tenant.studioId, p_owner_id: tenant.ownerId,
        p_skus: items.map(({ skuId }) => skuId),
      });
      const bySku = new Map(quoted.map((row) => [row.sku_id, row]));
      const demand = new Map<string, number>();
      for (const { skuId, quantity } of items) {
        const sku = bySku.get(skuId);
        if (!sku || !Number.isSafeInteger(sku.price_minor) || sku.price_minor <= 0) reject("PRODUCT_UNAVAILABLE");
        demand.set(sku.stock_key, (demand.get(sku.stock_key) ?? 0) + quantity);
      }
      const lines = items.map(({ skuId, quantity }) => {
        const sku = bySku.get(skuId)!;
        const lineTotalMinor = sku.price_minor * quantity;
        return {
          skuId, quantity, productId: sku.product_id, productName: sku.product_name, name: sku.sku_name,
          unitPriceMinor: sku.price_minor, unitPriceText: money(sku.price_minor), lineTotalMinor,
          lineTotalText: money(lineTotalMinor),
          availability: sku.available_bags >= (demand.get(sku.stock_key) ?? 0) ? "in_stock" : "out_of_stock",
        };
      });
      const issues = lines.filter((line) => line.availability === "out_of_stock")
        .map(({ skuId }) => ({ skuId, message: "缺货" }));
      const subtotalMinor = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
      return ok({
        lines, issues, sellable: issues.length === 0, subtotalMinor, subtotalText: money(subtotalMinor),
        shippingFeeMinor: 0, shippingFeeText: money(0), totalMinor: subtotalMinor, totalText: money(subtotalMinor),
      });
    }

    const addressId = body?.addressId;
    if (typeof addressId !== "string" || !idFormat.test(addressId)) reject("ADDRESS_REQUIRED");
    const expected = body?.expectedTotalMinor;
    if (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected <= 0 || expected > 2147483647) reject("INVALID_INPUT");
    const note = body?.buyerNote ?? "";
    if (typeof note !== "string" || note.length > 120) reject("INVALID_INPUT");
    const data = {
      addressId, buyerNote: note.trim(), expectedTotalMinor: expected,
      lines: items.map(({ skuId, quantity }) => ({ mpSkuId: skuId, quantity })),
    };
    const result = await api.rpc<{ orderId: string; idempotent: boolean }>("mp_create_retail_order", {
      p_payload: { ...tenant, ...data, idempotencyKey: idempotency(request), requestHash: await hash(JSON.stringify(data)) },
    });
    return ok({ order: await orderById(result.orderId), idempotent: result.idempotent }, result.idempotent ? 200 : 201);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    const failure = cause instanceof CommerceError ? cause :
      Object.hasOwn(failures, message) ? new CommerceError(message, ...failures[message]) : null;
    if (!failure) throw cause;
    return Response.json({ ok: false, error: { code: failure.code, message: failure.message } }, {
      status: failure.status, headers: noStore,
    });
  }
}

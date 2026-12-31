import { findMenuSku } from "@/domain/mp/menu-catalog";
import { formatCnyMinor } from "@/domain/mp/money";
import type { OrderStatus } from "@/domain/order";

export const COUNTER_PAYMENT_STATUS = "offline_pending" as const;
export const COUNTER_PAYMENT_LABEL = "待商家确认";

export type WeightSource = "serial" | "manual" | "simulator";

export type MenuMappingRow = {
  mpSkuId: string;
  productName: string;
  skuName: string;
  netWeightGrams: number;
  unitLabel: string;
  priceMinor: number;
  mapped: boolean;
  internalProductId: string | null;
  internalSkuId: string | null;
};

export type ReleasedLot = {
  id: string;
  lotCode: string;
  skuId: string;
  availableBags: number;
  isDemo: boolean;
};

export type WeightAssessment =
  | { ok: true; deltaGrams: number }
  | { ok: false; reason: string };

export function weightToleranceGrams(netWeightGrams: number): number {
  if (!Number.isInteger(netWeightGrams) || netWeightGrams <= 0) return 0;
  return Math.max(5, Math.round(netWeightGrams * 0.02));
}

export function assessBagWeight(input: {
  netWeightGrams: number;
  readingGrams: number | null;
  source: WeightSource | null;
  stable: boolean;
}): WeightAssessment {
  if (input.readingGrams == null || input.source == null) {
    return { ok: false, reason: "还没有重量。请读取电子秤，或改为手动录入。" };
  }
  if (!Number.isFinite(input.readingGrams) || input.readingGrams <= 0) {
    return { ok: false, reason: "重量无效，不能按这个读数结算。" };
  }
  if (input.source === "serial" && !input.stable) {
    return { ok: false, reason: "电子秤读数还不稳定。稳定后再结算，或改为手动录入。" };
  }
  const tolerance = weightToleranceGrams(input.netWeightGrams);
  const delta = Math.round((input.readingGrams - input.netWeightGrams) * 10) / 10;
  if (Math.abs(input.readingGrams - input.netWeightGrams) > tolerance) {
    return {
      ok: false,
      reason: `单袋 ${input.readingGrams} g 与标称 ${input.netWeightGrams} g 相差超过 ${tolerance} g。不能改价，也不能换成别的规格。`,
    };
  }
  return { ok: true, deltaGrams: delta };
}

export type CounterQuote =
  | {
      ok: true;
      mpSkuId: string;
      productName: string;
      skuName: string;
      unitLabel: string;
      netWeightGrams: number;
      quantityBags: number;
      unitPriceMinor: number;
      lineTotalMinor: number;
      unitPriceText: string;
      lineTotalText: string;
      internalSkuId: string;
      paymentStatus: typeof COUNTER_PAYMENT_STATUS;
      paymentLabel: typeof COUNTER_PAYMENT_LABEL;
    }
  | { ok: false; reason: string };

export function quoteCounterLine(
  row: MenuMappingRow | null,
  quantityBags: number,
): CounterQuote {
  if (!row) return { ok: false, reason: "请先选择商品规格。" };
  const menu = findMenuSku(row.mpSkuId);
  if (!menu) return { ok: false, reason: "价目上没有这个规格，不能销售。" };
  if (row.priceMinor !== menu.priceMinor || row.netWeightGrams !== menu.netWeightGrams) {
    return { ok: false, reason: "规格价格或净含量与官方价目不一致，已停止结算。" };
  }
  if (!row.mapped || !row.internalSkuId) {
    return { ok: false, reason: "这个规格还没有绑定库存，不能扣减，也不能结算。" };
  }
  if (!Number.isInteger(quantityBags) || quantityBags <= 0) {
    return { ok: false, reason: "袋数须为正整数。" };
  }
  const lineTotalMinor = menu.priceMinor * quantityBags;
  return {
    ok: true,
    mpSkuId: row.mpSkuId,
    productName: menu.product.name,
    skuName: menu.name,
    unitLabel: menu.unitLabel,
    netWeightGrams: menu.netWeightGrams,
    quantityBags,
    unitPriceMinor: menu.priceMinor,
    lineTotalMinor,
    unitPriceText: formatCnyMinor(menu.priceMinor),
    lineTotalText: formatCnyMinor(lineTotalMinor),
    internalSkuId: row.internalSkuId,
    paymentStatus: COUNTER_PAYMENT_STATUS,
    paymentLabel: COUNTER_PAYMENT_LABEL,
  };
}

export function pickReleasedLot(
  lots: ReleasedLot[],
  internalSkuId: string,
  quantityBags: number,
): { lot: ReleasedLot } | { blocked: "demo" | "short" } {
  const pool = lots.filter((lot) => lot.skuId === internalSkuId);
  const real = pool
    .filter((lot) => !lot.isDemo && lot.availableBags >= quantityBags)
    .sort((a, b) => b.availableBags - a.availableBags);
  if (real[0]) return { lot: real[0] };
  if (pool.some((lot) => lot.isDemo && lot.availableBags >= quantityBags)) {
    return { blocked: "demo" };
  }
  return { blocked: "short" };
}

export type PreparedSettlement =
  | {
      ok: true;
      lot: ReleasedLot;
      quote: Extract<CounterQuote, { ok: true }>;
      weight: Extract<WeightAssessment, { ok: true }>;
    }
  | { ok: false; reason: string };

export function prepareCounterSettlement(input: {
  row: MenuMappingRow | null;
  quantityBags: number;
  lots: ReleasedLot[];
  customerId: string;
  readingGrams: number | null;
  source: WeightSource | null;
  stable: boolean;
  roleCanWrite: boolean;
}): PreparedSettlement {
  if (!input.roleCanWrite) {
    return { ok: false, reason: "当前角色不能结算。请换有录入权限的账号。" };
  }
  if (input.source === "simulator") {
    return { ok: false, reason: "模拟读数仅用于检查界面。结算前请称重，或手动录入实测重量。" };
  }
  if (!input.customerId) {
    return { ok: false, reason: "请选择顾客。平板不新建客户档案。" };
  }
  const quote = quoteCounterLine(input.row, input.quantityBags);
  if (!quote.ok) return quote;
  const weight = assessBagWeight({
    netWeightGrams: quote.netWeightGrams,
    readingGrams: input.readingGrams,
    source: input.source,
    stable: input.stable,
  });
  if (!weight.ok) return weight;
  const picked = pickReleasedLot(input.lots, quote.internalSkuId, input.quantityBags);
  if ("blocked" in picked) {
    if (picked.blocked === "demo") {
      return { ok: false, reason: "只有演示库存。演示数据不能当作正式销售出库。" };
    }
    return { ok: false, reason: "没有足够的已放行成品可以出库。" };
  }
  return { ok: true, lot: picked.lot, quote, weight };
}

const FORBIDDEN_NOTE = /配比|生豆代号|烘焙曲线|RoR|排产/;

/** 订单备注只保留现场销售需要的事实，不写配方、生豆代号、曲线或排产。 */
export function counterOrderNotes(input: {
  productName: string;
  skuName: string;
  quantityBags: number;
  readingGrams: number;
  source: WeightSource;
  lotCode: string;
  clientKey: string;
}): string {
  const sourceLabel =
    input.source === "manual" ? "手动录入" : input.source === "simulator" ? "模拟读数" : "电子秤";
  const note = `现场销售 ${input.productName} ${input.skuName} ×${input.quantityBags}。单袋${sourceLabel} ${input.readingGrams} g。成品批次 ${input.lotCode}。请求 ${input.clientKey}。收款 ${COUNTER_PAYMENT_STATUS}，${COUNTER_PAYMENT_LABEL}。`;
  if (FORBIDDEN_NOTE.test(note)) {
    throw new Error("现场销售备注含顾客不可见内容");
  }
  return note;
}

export type CreateOutcome = "created" | "rejected" | "unconfirmed";

export function classifyCreateResponse(input: {
  networkError: boolean;
  httpStatus: number | null;
  ok: boolean;
}): CreateOutcome {
  if (input.networkError) return "unconfirmed";
  if (input.httpStatus != null && input.httpStatus >= 500) return "unconfirmed";
  if (input.httpStatus == null) return "unconfirmed";
  if (input.ok && input.httpStatus < 300) return "created";
  return "rejected";
}

export function confirmCanContinue(input: { ok: boolean; message: string }): boolean {
  if (input.ok) return true;
  return input.message.includes("仅草稿订单可确认");
}

export type CounterAttemptPhase = "creating" | "unconfirmed" | "open" | "settled" | "failed";

export type CounterAttempt = {
  phase: CounterAttemptPhase;
  orderId: string | null;
  clientKey: string;
  reserveKey: string;
  shipKey: string;
  draft?: {
    studioId: string;
    body: string;
    quantityBags: number;
    finishedLotId: string;
    productName: string;
  };
};

export const EXPECTED_STUDIO_HEADER = "x-expected-studio-id";

export function counterStudioHeaders(studioId: string, init?: HeadersInit): Headers {
  const headers = new Headers(init);
  headers.set(EXPECTED_STUDIO_HEADER, studioId);
  return headers;
}

export type ReconcileDecision =
  | { action: "resume"; orderId: string }
  | { action: "hold"; reason: string }
  | { action: "missing" };

/** 建单响应丢失后，用备注里的请求号对照已有订单。查不到不等于可以自动再扣库存。 */
export function reconcileUnconfirmedCreate(input: {
  clientKey: string;
  queryOk: boolean;
  orders: Array<{ id: string; notes: string | null }>;
}): ReconcileDecision {
  if (!input.clientKey) return { action: "hold", reason: "没有请求号，不能判断是不是同一单。" };
  if (!input.queryOk) return { action: "hold", reason: "订单列表没有读到。先不要再开一单。" };
  const matches = input.orders.filter((order) => (order.notes ?? "").includes(`请求 ${input.clientKey}。`));
  if (matches.length > 1) return { action: "hold", reason: "找到多笔相同请求。先人工核对，不要再开一单。" };
  if (matches.length === 1 && matches[0]) return { action: "resume", orderId: matches[0].id };
  return { action: "missing" };
}

/** 建单结果不明，或已有未完成订单时，禁止再开一单。 */
export function blockNewSale(attempt: CounterAttempt | null): string | null {
  if (!attempt) return null;
  if (attempt.phase === "creating" || attempt.phase === "unconfirmed") {
    return "上一笔结算结果未确认。请先到现场订单核对，不要再次扣库存。";
  }
  if (attempt.phase === "open") {
    return "已有未完成结算。请先继续这一单，不要重新开单。";
  }
  if (attempt.orderId && attempt.phase !== "settled" && attempt.phase !== "failed") {
    return "已有未完成结算。请先继续这一单，或到现场订单核对。";
  }
  return null;
}

export type SettlementStep = "confirm" | "reserve" | "ship" | "done";

export function nextSettlementStep(input: {
  orderStatus: OrderStatus;
  reservedBags: number;
  shippedBags: number;
  quantityBags: number;
}): SettlementStep | { blocked: string } {
  if (input.orderStatus === "cancelled") {
    return { blocked: "订单已取消，不能继续出库。" };
  }
  if (input.orderStatus === "completed" || input.shippedBags >= input.quantityBags) {
    return "done";
  }
  if (input.orderStatus === "draft") return "confirm";
  if (input.reservedBags < input.quantityBags) return "reserve";
  return "ship";
}

export function weightSourceLabel(source: WeightSource | null): string {
  if (source === "serial") return "电子秤";
  if (source === "manual") return "手动录入";
  if (source === "simulator") return "模拟读数";
  return "未称重";
}

export function bagDifferenceLabel(target: number, reading: number | null): string {
  if (reading === null || !Number.isFinite(reading) || reading <= 0) return "待称量";
  const tenths = Math.round(Math.abs(reading - target) * 10);
  if (reading === target) return "与标称一致";
  const grams = tenths === 0 ? "不足 0.1" : String(tenths / 10);
  return `比标称${reading < target ? "轻" : "重"} ${grams} g`;
}

// Subtract only a local, explicitly captured container weight. Do not send scale commands.
export function netBagGrams(raw: string, tare: number): number | null {
  const value = raw.trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(value) || !Number.isFinite(tare) || tare < 0) return null;
  const gross = Number(value);
  if (gross > 50000 || gross < tare) return null;
  return Math.round((gross - tare) * 1000) / 1000;
}

import { describe, expect, it } from "vitest";
import { findMenuSku } from "@/domain/mp/menu-catalog";
import {
  assessBagWeight,
  netBagGrams,
  bagDifferenceLabel,
  blockNewSale,
  classifyCreateResponse,
  confirmCanContinue,
  counterOrderNotes,
  nextSettlementStep,
  prepareCounterSettlement,
  quoteCounterLine,
  reconcileUnconfirmedCreate,
  type MenuMappingRow,
  type ReleasedLot,
} from "./tablet-counter";

const rock = findMenuSku("rock_blend_1_227");
if (!rock) throw new Error("官方价目缺少岩石 227g");

const mapped: MenuMappingRow = {
  mpSkuId: "rock_blend_1_227",
  productName: rock.product.name,
  skuName: rock.name,
  netWeightGrams: rock.netWeightGrams,
  unitLabel: rock.unitLabel,
  priceMinor: rock.priceMinor,
  mapped: true,
  internalProductId: "prod-1",
  internalSkuId: "sku-1",
};

const lot: ReleasedLot = {
  id: "lot-1",
  lotCode: "PACK-001",
  skuId: "sku-1",
  availableBags: 4,
  isDemo: false,
};

describe("现场称重结算", () => {
  it("只使用官方价目，不接受改价", () => {
    const quote = quoteCounterLine(mapped, 2);
    expect(quote.ok).toBe(true);
    if (!quote.ok) return;
    expect(quote.unitPriceMinor).toBe(4580);
    expect(quote.lineTotalMinor).toBe(9160);
    expect(quote.lineTotalText).toBe("¥91.60");
    expect(quote.paymentStatus).toBe("offline_pending");
    expect(quoteCounterLine({ ...mapped, priceMinor: 100 }, 1).ok).toBe(false);
    expect(quoteCounterLine({ ...mapped, mapped: false, internalSkuId: null }, 1).ok).toBe(false);
  });

  it("重量超出标称容差时拒绝，并不另算价格", () => {
    expect(
      assessBagWeight({
        netWeightGrams: 227,
        readingGrams: 227.4,
        source: "manual",
        stable: true,
      }).ok,
    ).toBe(true);
    const rejected = assessBagWeight({
      netWeightGrams: 227,
      readingGrams: 250,
      source: "manual",
      stable: true,
    });
    expect(rejected.ok).toBe(false);
    expect(
      assessBagWeight({
        netWeightGrams: 227,
        readingGrams: 227,
        source: "serial",
        stable: false,
      }).ok,
    ).toBe(false);
  });

  it("演示库存和未放行数量都不能出库", () => {
    const demo: ReleasedLot = { ...lot, isDemo: true };
    const prepared = prepareCounterSettlement({
      row: mapped,
      quantityBags: 1,
      lots: [demo],
      customerId: "cust-1",
      readingGrams: 227,
      source: "manual",
      stable: true,
      roleCanWrite: true,
    });
    expect(prepared.ok).toBe(false);
    if (prepared.ok) return;
    expect(prepared.reason).toContain("演示");

    const viewer = prepareCounterSettlement({
      row: mapped,
      quantityBags: 1,
      lots: [lot],
      customerId: "cust-1",
      readingGrams: 227,
      source: "manual",
      stable: true,
      roleCanWrite: false,
    });
    expect(viewer.ok).toBe(false);
  });

  it("备注不包含配比、生豆代号、曲线或排产", () => {
    const note = counterOrderNotes({
      productName: rock.product.name,
      skuName: rock.name,
      quantityBags: 1,
      readingGrams: 227,
      source: "manual",
      lotCode: "PACK-001",
      clientKey: "req-1",
    });
    expect(note).toContain("请求 req-1");
    expect(note).toContain("offline_pending");
    expect(note).toContain("待商家确认");
    expect(note).not.toMatch(/配比|生豆|曲线|RoR|排产/);
  });

  it("建单响应丢失时视为未确认，已开单后不能再开一单", () => {
    expect(classifyCreateResponse({ networkError: true, httpStatus: null, ok: false })).toBe(
      "unconfirmed",
    );
    expect(classifyCreateResponse({ networkError: false, httpStatus: 500, ok: false })).toBe(
      "unconfirmed",
    );
    expect(classifyCreateResponse({ networkError: false, httpStatus: 422, ok: false })).toBe(
      "rejected",
    );
    expect(
      blockNewSale({
        phase: "unconfirmed",
        orderId: null,
        clientKey: "req-1",
        reserveKey: "r",
        shipKey: "s",
      }),
    ).toContain("不要再次扣库存");
    expect(
      blockNewSale({
        phase: "open",
        orderId: "order-1",
        clientKey: "req-1",
        reserveKey: "r",
        shipKey: "s",
      }),
    ).toContain("不要重新开单");
    expect(blockNewSale({ phase: "settled", orderId: "order-1", clientKey: "req-1", reserveKey: "r", shipKey: "s" })).toBe(
      null,
    );
  });

  it("模拟接口：断网、重复提交和库存不足", () => {
    expect(classifyCreateResponse({ networkError: true, httpStatus: null, ok: false })).toBe(
      "unconfirmed",
    );
    const lost = blockNewSale({
      phase: "unconfirmed",
      orderId: null,
      clientKey: "req-1",
      reserveKey: "same-reserve",
      shipKey: "same-ship",
    });
    expect(lost).toContain("不要再次扣库存");
    expect(
      blockNewSale({
        phase: "open",
        orderId: "order-1",
        clientKey: "req-1",
        reserveKey: "same-reserve",
        shipKey: "same-ship",
      }),
    ).toContain("不要重新开单");
    const short = prepareCounterSettlement({
      row: mapped,
      quantityBags: 5,
      lots: [{ ...lot, availableBags: 1 }],
      customerId: "cust-1",
      readingGrams: 227,
      source: "manual",
      stable: true,
      roleCanWrite: true,
    });
    expect(short.ok).toBe(false);
    if (short.ok) return;
    expect(short.reason).toContain("没有足够");
    expect(
      reconcileUnconfirmedCreate({
        clientKey: "req-1",
        queryOk: true,
        orders: [{ id: "order-9", notes: counterOrderNotes({
          productName: rock.product.name,
          skuName: rock.name,
          quantityBags: 1,
          readingGrams: 227,
          source: "manual",
          lotCode: "PACK-001",
          clientKey: "req-1",
        }) }],
      }).action,
    ).toBe("resume");
    expect(reconcileUnconfirmedCreate({ clientKey: "req-1", queryOk: false, orders: [] }).action).toBe("hold");
    expect(reconcileUnconfirmedCreate({ clientKey: "req-1", queryOk: true, orders: [] }).action).toBe("missing");
  });

  it("确认冲突可以继续，出库按预留和已发数量决定下一步", () => {
    expect(confirmCanContinue({ ok: false, message: "仅草稿订单可确认" })).toBe(true);
    expect(confirmCanContinue({ ok: false, message: "找不到订单" })).toBe(false);
    expect(
      nextSettlementStep({
        orderStatus: "draft",
        reservedBags: 0,
        shippedBags: 0,
        quantityBags: 1,
      }),
    ).toBe("confirm");
    expect(
      nextSettlementStep({
        orderStatus: "confirmed",
        reservedBags: 0,
        shippedBags: 0,
        quantityBags: 1,
      }),
    ).toBe("reserve");
    expect(
      nextSettlementStep({
        orderStatus: "confirmed",
        reservedBags: 1,
        shippedBags: 0,
        quantityBags: 1,
      }),
    ).toBe("ship");
    expect(
      nextSettlementStep({
        orderStatus: "completed",
        reservedBags: 1,
        shippedBags: 1,
        quantityBags: 1,
      }),
    ).toBe("done");
  });
});

it("单袋偏差显示不改变计价和结算容差", () => {
  expect(bagDifferenceLabel(227, null)).toBe("待称量");
  expect(bagDifferenceLabel(227, NaN)).toBe("待称量");
  expect(bagDifferenceLabel(227, 227)).toBe("与标称一致");
  expect(bagDifferenceLabel(227, 225.8)).toBe("比标称轻 1.2 g");
  expect(bagDifferenceLabel(227, 228.3)).toBe("比标称重 1.3 g");
  expect(bagDifferenceLabel(227, 227.01)).toContain("不足");
});

it("称重只以去皮后的净重核对规格，拒绝异常毛重和错误皮重", () => {
  expect(netBagGrams("239.1", 12.1)).toBe(227);
  expect(netBagGrams("12.1", 12.1)).toBe(0);
  expect(netBagGrams("10", 12)).toBeNull();
  expect(netBagGrams("227", -1)).toBeNull();
  for (const invalid of ["", "2.27e2", "0xe3", "50001", "227g", "227.0001"]) {
    expect(netBagGrams(invalid, 0)).toBeNull();
  }
});

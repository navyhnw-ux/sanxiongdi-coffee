/**
 * UI 核验夹具数据（仅供 /ui-preview 与单测）。
 * 明确标注演示；不得写入云端，不得冒充真实业务记录。
 */

import type { GreenLotListItem } from "@/domain/catalog";
import type { RoastBatch } from "@/domain/catalog";
import type { OrderStatus } from "@/domain/order";

export const UI_FIXTURE_BANNER =
  "UI 核验夹具 · 演示数据 · 非业务台账 · 不会写入云端";

export const UI_FIXTURE_GREEN_LOTS: GreenLotListItem[] = [
  {
    id: "ui-fix-lot-1",
    ownerId: "ui-fixture",
    profileId: "ui-fix-profile-1",
    supplierId: "ui-fix-sup-1",
    supplierLotCode: "UI-ET-YRG-001",
    receivedDate: "2026-11-10",
    moisturePercent: 10.8,
    moistureMethod: null,
    densityValue: null,
    densityUnit: null,
    notes: "UI_FIXTURE",
    createdAt: "2026-11-10T02:00:00.000Z",
    updatedAt: "2026-11-10T02:00:00.000Z",
    profileName: "耶加雪菲 · 日晒",
    originCountry: "埃塞俄比亚",
    region: "耶加雪菲",
    processMethod: "日晒",
    variety: "Heirloom",
    supplierName: "夹具供应商 A",
    balances: [
      {
        id: "ui-fix-bal-1",
        ownerId: "ui-fixture",
        greenBeanLotId: "ui-fix-lot-1",
        locationId: "ui-fix-loc",
        onHandGrams: 42000,
        releasedQty: 42000,
        pendingQty: 0,
        quarantinedQty: 0,
        rejectedQty: 0,
        reservedQty: 5000,
        updatedAt: "2026-11-10T02:00:00.000Z",
      },
    ],
  },
  {
    id: "ui-fix-lot-2",
    ownerId: "ui-fixture",
    profileId: "ui-fix-profile-2",
    supplierId: "ui-fix-sup-2",
    supplierLotCode: "UI-CO-WAS-002",
    receivedDate: "2026-11-12",
    moisturePercent: 11.2,
    moistureMethod: null,
    densityValue: null,
    densityUnit: null,
    notes: "UI_FIXTURE",
    createdAt: "2026-11-12T03:00:00.000Z",
    updatedAt: "2026-11-12T03:00:00.000Z",
    profileName: "哥伦比亚 · 水洗",
    originCountry: "哥伦比亚",
    region: "蕙兰",
    processMethod: "水洗",
    variety: "Caturra",
    supplierName: "夹具供应商 B",
    balances: [
      {
        id: "ui-fix-bal-2",
        ownerId: "ui-fixture",
        greenBeanLotId: "ui-fix-lot-2",
        locationId: "ui-fix-loc",
        onHandGrams: 18000,
        releasedQty: 0,
        pendingQty: 18000,
        quarantinedQty: 0,
        rejectedQty: 0,
        reservedQty: 0,
        updatedAt: "2026-11-12T03:00:00.000Z",
      },
    ],
  },
  {
    id: "ui-fix-lot-3",
    ownerId: "ui-fixture",
    profileId: "ui-fix-profile-3",
    supplierId: "ui-fix-sup-1",
    supplierLotCode: "UI-HOLD-003",
    receivedDate: "2026-11-08",
    moisturePercent: 12.5,
    moistureMethod: null,
    densityValue: null,
    densityUnit: null,
    notes: "UI_FIXTURE",
    createdAt: "2026-11-08T01:00:00.000Z",
    updatedAt: "2026-11-08T01:00:00.000Z",
    profileName: "巴西 · 半水洗",
    originCountry: "巴西",
    region: "米纳斯",
    processMethod: "半水洗",
    variety: "Mundo Novo",
    supplierName: "夹具供应商 A",
    balances: [
      {
        id: "ui-fix-bal-3",
        ownerId: "ui-fixture",
        greenBeanLotId: "ui-fix-lot-3",
        locationId: "ui-fix-loc",
        onHandGrams: 8000,
        releasedQty: 0,
        pendingQty: 0,
        quarantinedQty: 8000,
        rejectedQty: 0,
        reservedQty: 0,
        updatedAt: "2026-11-08T01:00:00.000Z",
      },
    ],
  },
];

export const UI_FIXTURE_ROAST_BATCHES: RoastBatch[] = [
  {
    id: "ui-fix-rb-1",
    ownerId: "ui-fixture",
    batchCode: "RB-UI-001",
    status: "roasting",
    machineId: null,
    operatorName: "夹具烘焙师",
    plannedInputGrams: 12000,
    actualInputGrams: 11950,
    dropOutputGrams: null,
    lossGrams: null,
    lossReason: null,
    outputMeasurePoint: null,
    targetNotes: "UI_FIXTURE",
    cancelReason: null,
    roastedLotId: null,
    createdAt: "2026-11-15T01:00:00.000Z",
    updatedAt: "2026-11-15T01:30:00.000Z",
  },
  {
    id: "ui-fix-rb-2",
    ownerId: "ui-fixture",
    batchCode: "RB-UI-002",
    status: "awaiting_review",
    machineId: null,
    operatorName: "夹具烘焙师",
    plannedInputGrams: 10000,
    actualInputGrams: 9980,
    dropOutputGrams: 8500,
    lossGrams: 1480,
    lossReason: null,
    outputMeasurePoint: "drop",
    targetNotes: "UI_FIXTURE",
    cancelReason: null,
    roastedLotId: null,
    createdAt: "2026-11-14T08:00:00.000Z",
    updatedAt: "2026-11-14T09:00:00.000Z",
  },
  {
    id: "ui-fix-rb-3",
    ownerId: "ui-fixture",
    batchCode: "RB-UI-003",
    status: "draft",
    machineId: null,
    operatorName: null,
    plannedInputGrams: 8000,
    actualInputGrams: null,
    dropOutputGrams: null,
    lossGrams: null,
    lossReason: null,
    outputMeasurePoint: null,
    targetNotes: "UI_FIXTURE",
    cancelReason: null,
    roastedLotId: null,
    createdAt: "2026-11-16T02:00:00.000Z",
    updatedAt: "2026-11-16T02:00:00.000Z",
  },
];

export type UiFixtureOrderRow = {
  id: string;
  code: string;
  customerName: string;
  status: OrderStatus;
  isDemo: true;
};

export const UI_FIXTURE_ORDERS: UiFixtureOrderRow[] = [
  {
    id: "ui-fix-ord-1",
    code: "SO-UI-001",
    customerName: "夹具门店 · 静安",
    status: "confirmed",
    isDemo: true,
  },
  {
    id: "ui-fix-ord-2",
    code: "SO-UI-002",
    customerName: "夹具批发 · 浦东",
    status: "partially_shipped",
    isDemo: true,
  },
  {
    id: "ui-fix-ord-3",
    code: "SO-UI-003",
    customerName: "夹具咖啡厅",
    status: "draft",
    isDemo: true,
  },
];

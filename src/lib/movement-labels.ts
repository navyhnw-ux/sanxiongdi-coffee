/** 库存流水类型展示文案（只读映射，不改过账口径） */

const LABELS: Record<string, string> = {
  goods_receipt: "生豆入库",
  goods_receipt_reversal: "入库冲销",
  quality_release: "质量放行",
  reservation: "预留",
  reservation_release: "预留释放",
  roast_issue: "烘焙领料",
  roast_return: "烘焙退料",
};

export function movementTypeLabel(type: string): string {
  return LABELS[type] ?? type;
}

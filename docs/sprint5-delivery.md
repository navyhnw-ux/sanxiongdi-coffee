# Sprint 5 交付说明

## 范围（已实现）

- 配方 / 版本 / 原料比例校验（容差可配）
- 烘焙前拼配计划（生豆重量基准；扣减仍走领料）
- 烘焙后拼配（熟豆扣减 → 新拼配 Lot + 成本）
- 包装 BOM、包材库存、包装生产（散豆+包材 → 成品 Lot；损耗须原因）
- 成本分录：拼配投入 / 散豆 / 包材；单位成本分母=合格产出

未做：Sprint 6+（订单、出库、退货、盘点、建议引擎）。

## 状态文案

复用 `StatusBadge` + `RECIPE_VERSION_STATUS_LABEL` / `PRODUCTION_RUN_STATUS_LABEL` / `QUALITY_STATUS_LABEL`（草稿、已发布、已完成、待检等），无英文 status 残留。

## 测试与门禁

- `npm test`：**64** passed
- lint / typecheck / build：通过

## 待确认

- 工作室真实产品/SKU/包材编码与损耗上限
- 烘焙前拼配是否要在计划时即预留生豆（当前仅记计划，扣减走领料）
- 成品 Lot 质量放行是否与杯测同一确认闸
- 成本币种/含税口径与分摊细则

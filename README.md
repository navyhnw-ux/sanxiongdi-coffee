# 三兄弟咖啡烘焙一体化管理平台

独立烘焙师 / 小型工作室用的生产—库存—经营管理 Web 应用（规格 V2.2）。

## 当前进度

### Sprint 0

- 设计系统、四级导航、工作台骨架
- 领域纯函数：可用库存、损耗、阶段指标、RoR

### Sprint 1

- 供应商、生豆档案、Lot、默认仓位「主仓」
- 入库单草稿 → 过账、冲销；库存流水只追加
- 余额三层：实物 / 质量状态 / 预留；质量放行
- 本地 SQLite 持久化；Postgres/Supabase 迁移 SQL 已提供
- 幂等键 + 并发预留集成测试

### Sprint 2

- 烘焙批次状态机、领料 / 退料、现场事件与熟豆批次

### Sprint 3

- Artisan CSV/TSV 解析与原始文件存储（`roast_files`）
- 数据质量报告、BT/ET/RoR 图表（Recharts）、阶段指标
- 页面：`/production/roasts/[id]/curve`
- 迁移：`supabase/migrations/20261115_sprint3_curves.sql`
- Fixture：`fixtures/curves/`（标注演示数据）

### Sprint 4

- 杯测模板/版本、会话草稿→提交；质量状态须确认后才改写熟豆 Lot
- 批次比较（2–6）、受控实验（单主变量）
- 页面：`/production/cupping`、`/production/compare`、`/production/experiments`
- 迁移：`supabase/migrations/20261115_sprint4_cupping.sql`
- 交付说明：`docs/sprint4-delivery.md`

### Sprint 5

- 配方版本（草稿→发布；被生产引用后不可改）
- 烘焙前/后拼配（重量基准与成本函数分开）
- 包装 BOM、包装生产（扣减散豆+包材→成品 Lot）、成本分录
- 页面：`/production/recipes`、`/production/blends`、`/production/packaging`
- 迁移：`supabase/migrations/20261115_sprint5_recipes.sql`
- 交付说明：`docs/sprint5-delivery.md`

### Sprint 6

- 客户、订单（确认/取消）、成品预留、部分出库
- 退货待检 → 放行/不合格；成品盘点调整流水；生豆单据冲销
- 全链路追溯（订单→出库→成品→生产→烘焙→生豆）
- 页面：`/commerce/orders`、`/commerce/shipments`、`/commerce/returns`、`/commerce/stocktakes`、`/commerce/trace`
- 迁移：`supabase/migrations/20261115_sprint6_orders.sql`
- 交付说明：`docs/sprint6-delivery.md`

### Sprint 7

- 同机历史批次检索、数据质量诊断、候选假设、实验建议（L0–L3；本轮不开放 L4）
- 结果标注「建议 / 试验」；禁止自动下发或改写生产参数
- 页面：`/production/suggestions`、`/production/suggestions/[batchId]`
- 迁移：`supabase/migrations/20261115_sprint7_suggestions.sql`
- 交付说明：`docs/sprint7-delivery.md`

### 机边适配层 · HB 只读（本轮增量）

- 机型注册表；HB Model S TC4 直连读取（Web Serial）+ Standard 串口设置（协议待真机确认）
- hb-tc4-simulator 演示；Cropster Excel + Artisan CSV 导入
- 页面：`/production/machines`；文档：`docs/machine-adapter-hb.md`
- **禁止**发送控制指令；云端无真机时只用模拟器

### Supabase 云同步

- 未设置云端环境变量 → 离线预览（本地 SQLite，无需登录）
- 设置 `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`（或兼容旧名 `NEXT_PUBLIC_SUPABASE_ANON_KEY`）→ Auth + RLS + 跨设备同步
- 迁移说明见 `docs/supabase-sync.md`
- **切勿**把 service_role / 数据库密码写入仓库或用户界面文案

## 本地运行

```bash
npm install
npm run dev
```

端口：`3847`。数据文件：`.data/sprint1.sqlite`（已 gitignore）。云端模式复制 `.env.example` 为 `.env.local` 并填入 Project URL 与可发布密钥。

## 检查

```bash
npm run test
npm run lint
npm run typecheck
npm run build
```

## UI 规则

见 `.cursorrules` 与 `.cursor/rules/ui-ux-engineering.mdc`。

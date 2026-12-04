# 三兄弟咖啡烘焙一体化管理平台

| 维度 | 版本 |
|------|------|
| 产品规格 | **V2.2**（[`docs/prd-v2.2.md`](docs/prd-v2.2.md)） |
| UI 规范 | **V1.0**（[`docs/design-system.md`](docs/design-system.md)） |
| 代码轮次 | **R8.2** |

独立烘焙师 / 小型工作室用的生产—库存—经营管理 Web 应用。

## 当前进度

### Sprint 0

- 设计系统、四级导航、工作台骨架
- 领域纯函数：可用库存、损耗、阶段指标、RoR

### UI 设计规范 V1.0（R8.2）

- 令牌与组件约定见 [`docs/design-system.md`](docs/design-system.md)；根摘要见 [`DESIGN.md`](DESIGN.md)
- 自托管 OFL 字体见 [`src/fonts/README.md`](src/fonts/README.md)（不依赖 Google Fonts CDN）
- 车间现场 `/production/live` 保持深色（`.floor-dark`）

### r8.2 计划（库存与生产可靠性）

- 全库静态审计与可执行修复清单：[`docs/r8.2-inventory-production-audit.md`](docs/r8.2-inventory-production-audit.md)
- 优先：事务回滚语义、云同步原子性、`studio_id` 边界、质量门禁与成品分层
- 版本约定：产品规格 V2.2 · UI 规范 V1.0 · 代码迭代 R8.x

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
- 设置下列变量 → Auth + RLS + 跨设备同步（见「环境变量」）
- 迁移说明见 `docs/supabase-sync.md`
- **切勿**把 `service_role`、数据库密码或真实可发布密钥写入仓库或用户界面文案

## 本地运行

```bash
npm install
npm run dev
```

- 开发服务器默认端口：`3847`
- 本地数据文件：`.data/sprint1.sqlite`（已 gitignore）
- 云端模式：复制 `.env.example` 为 `.env.local`，只填写下方「可发布」变量名对应的值

### 环境变量（仅名称）

| 变量名 | 用途 |
|--------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 可发布（publishable / anon）密钥 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 兼容旧名；已设 `PUBLISHABLE_KEY` 时可省略 |
| `SQLITE_PATH` | 可选；离线 SQLite 路径 |
| `AI_BASE_URL` | 可选；袋标 OCR 的 OpenAI 兼容网关根 URL |
| `AI_API_KEY` | 可选；AI 网关密钥（勿提交仓库） |
| `AI_VISION_MODEL` | 可选；默认 `gpt-4o-mini` |
| `AI_OCR_ALLOW_DEMO` | 可选；无密钥时是否允许演示袋标草稿 |

袋标拍照回填约定见 [`docs/ai-integration.md`](docs/ai-integration.md)。未配置 AI 时开发环境返回标明演示的草稿，不会假装真实识别。

不要设置 `SUPABASE_SERVICE_ROLE_KEY` / `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` 或数据库密码；应用会拒绝 service_role。

### 远程迁移历史（重要）

远程 Supabase 上的迁移版本历史与本仓库 `supabase/migrations/` **不完全一一对应**：

- migration **9**（RLS initplan + FK indexes）在远程被拆成 **3** 个独立版本应用
- `studios_members` 在远程被拆成 **4** 个独立版本应用

因此在对齐历史之前，**不要**对已有远程项目运行 `supabase db push`（否则可能重复应用或与远程版本表冲突）。先核对 `supabase_migrations.schema_migrations`，再决定是否 repair / rebase。本地离线开发用 SQLite，不依赖 `db push`。

## 检查

```bash
npm run check:migrations
npm run lint
npm run typecheck
npm run test
npm run build
```

CI：[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 在 push/PR 上跑上述全部检查。migration 漂移检查见 `scripts/check-migration-drift.mjs`（不连接远程；apply 前仍须人工核对 `schema_migrations`）。

## Vercel 部署（构建设置）

| 项 | 值 |
|----|-----|
| 框架 | Next.js |
| Build Command | `npm run build` |
| Output Directory | （默认，Next.js） |
| Install Command | `npm install` |
| Node.js Version | `22.x` |
| Dev / Preview 端口（本地） | `3847` |

### 需要的环境变量名（只填名称，勿提交值）

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`（可选兼容名）
- `SQLITE_PATH`（可选；Vercel 无持久磁盘时通常不设，走云端或内存）

不要设置：`SUPABASE_SERVICE_ROLE_KEY`、`NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`、数据库密码。也不要在仓库或这次部署里写入小程序 AppSecret。

### 微信小程序不在这次部署里

`apps/miniprogram` 是独立的 Taro 工程。`.vercelignore` 把它排除在 Vercel 上传之外。根目录 `npm run build` 只构建网页和 iPad。小程序只请求已部署站点上的 `/api/mp/v1`。打包、用微信开发者工具打开 `dist`，以及上传时填写的后端域名，见 [`docs/miniprogram-wechat.md`](docs/miniprogram-wechat.md)。

预烘焙订单目前写在 `.data/mp-sales-preview.json`。Vercel 没有持久磁盘，测试站上的下单和进度不能靠这个文件保留。这一增量没有改成托管库。

## UI 规则

见 `.cursorrules`、`DESIGN.md` 与 `.cursor/rules/ui-ux-engineering.mdc`。

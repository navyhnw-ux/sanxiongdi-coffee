# 三兄弟咖啡 OS 项目审计报告

- 仓库：`navyhnw-ux/sanxiongdi-coffee`
- 审计日期：2026-11-23
- 性质：只读。未改业务代码，未连接线上 Supabase，未执行 migration，未 push，未开 PR。
- 工作树起点：`docs/store-ops-plan-v3` @ `6761172`，干净，无未提交修改，无 stash。该分支比 `main` 超前 6 个只改文档的提交，落后 0。

## 1. 三条代码线

| 线 | 提交 | 相对 main | 内容 | 发布状态 |
|----|------|-----------|------|----------|
| L1 GitHub `main` | `3ba847f` | — | r8.1。Sprint 1–7、工作室 RLS 文件、云桥、UI 规范 V1.0 | 已合并。开放 PR #3 **不是**这条线的内容 |
| L2 `cursor/ui-v1-phase1-6c81` | `dbfb768` | 祖先就是 main，超前 20 提交 | r8.2（`23da9c1`…`71896d2`）+ UI V1 导航与列表 | 远端有分支，未合并 |
| L3 `local/integration-ui-ai-v1` | `e44710d` | 祖先是 main；包含 L2 全部提交，再超前 19 | L2 + UI V2 P0（`00e6aed`）+ AI V1.2（`2dceacf`）的 no-ff 合并及修复 | **从未推送**。本次从上传 bundle 取出 |

其他远端分支（未逐文件当第四条产品线）：`cursor/r82-tx-idempotency-6c81` @ `23da9c1`（PR #3，只有回滚与事务内幂等）、`cursor/r82-inventory-production-audit-6c81`、`cursor/supabase-sync-5f06`、若干 UI redesign、`ui/design-system-v1`。PR #3 标题为账本 Result.err 回滚与事务内幂等，状态 OPEN，基线 main。它不包含后续 r8.2 的云桥、RPC 文件和 UI V1。

### Bundle

上传 zip 内：

- `sanxiongdi-coffee-integration-ui-ai-v1-e44710d.bundle` SHA256 `552e5474ef06eea98a55a5dad6f8dfca55773d4bb6f22be252539d3c9245c19b` 通过
- `integration-notes.md` SHA256 通过
- 清单中的 `integration-ui-ai-evidence-e44710d.zip` **不在压缩包里**，无法复核截图

`git bundle verify`：okay，完整历史。三个 ref：`e44710d`、`00e6aed`（UI V2 P0）、`2dceacf`（AI V1.2）。已 `fetch` 到本地 `refs/audit/*`，没有 checkout，没有改工作区源码。

集成说明中的合并决定（采纳为 L3 事实，不是本审计新做的合并）：运行时用 r8.2 的角色与「读不推」；工作台/批次列表/新建烘焙用 UI V2；多行领料保持入口拒绝；AI 分析与实验保留；两条 r8.2 migration **只是文件，未执行**。

### 本环境测试

在 L1 工作区（与 main 代码相同）执行 `npm ci` 与 `npm test`。无 Supabase 环境变量。结果：29 个测试文件、103 条通过，内存 SQLite。未检出 L2/L3 重跑。L3 说明记载 62 文件 / 233 通过，此处只转述。

L1 测试文件 29，L2 48，L3 62。增量主要是事务、云桥、RPC 静态夹具、角色矩阵、导航、成品对账、AI 证据与效率 UI。

## 2. 文档版本

| 文件 | 在哪 | 状态 |
|------|------|------|
| `docs/prd-v2.2.md` | 三条线都有（L1 起） | 烘焙台账的主规格。曲线与库存守恒仍有效 |
| `docs/design-system.md` | 同上 | UI 规范 V1.0。§7 的「已修」范围小于风险清单 |
| `docs/store-ops-plan-v3.md` 至 `v3.3.md` | **仅** `docs/store-ops-plan-v3` 分支 | 设计。v3.3 是门店冻结基准；开工基线仍待确认 |
| `docs/product/three-brothers-coffee-os-product-plan-v1.0.md` | 仅该文档分支 | 总规划，含未拍板的 POS/支付 |
| `docs/architecture/...-v0.2.md` | 仅该文档分支 | 架构稿，待评审。核对基线写的是 main |
| `docs/supabase-sync.md`、`docs/ai-integration.md`、sprint 交付说明 | L1 起 | 同步与 AI 边界 |
| L2/L3 另有 | r8.2 迁移对齐、UI V1 诊断、AI V1.2 报告、`docs/ui-efficiency-v2-p0.md` | 不在当前文档分支 |
| 杯测 CVA、ISO 6668、生豆筛网瑕疵标准 | **缺失** | 见 `DOC-CONFLICTS.md` 补页建议 |
| 门店 v1/v2 评审路径 `/workspace/threebro/reviews/...` | **本仓库没有** | 不假设其内容 |

## 3. 数据库与 RPC（文件级）

L1 `supabase/migrations` 共 10 个 SQL：Sprint 1 生豆库存到 Sprint 7 建议，加上 auth RLS、initplan/外键索引、`studios_members`。方言是 Postgres。本地镜像是 `src/db/sqlite-schema.sql`（约 50 张表）。Sprint 1 的表在 Postgres 用小写 `create table`，与后续文件的 `CREATE TABLE` 是同一批对象。

L1 上 SQLite 与这些迁移的表集合一致（含 `audit_logs`、生豆与库存）。工作室表在 `studios_members` 迁移里，SQLite 应用库**没有** `studios` / `studio_members` 列同步进本地 schema。云端业务表有 `studio_id`，本地服务仍以 `owner_id` 过滤。这是结构漂移，不是「已经多租户」。

RLS（文件，未对线上库执行）：业务表启用；`anon` 无权限；流水表禁止更新删除；`private.is_studio_member` / `has_studio_role`；角色 `owner|manager|roaster|viewer`；viewer 不能读配方明细。没有 `staff`。

L2/L3 追加两个未执行文件：

- `20261116_r82_inventory_rpc.sql`：成品质量分层列、`loss_grams/loss_reason`、`studio_rpc_idempotency`，以及 `r82_post_goods_receipt`、冲销、生豆放行、预留、领料、退料、完成批次、拼配、包装、成品预留、出库、退货收货与质检。内部用 `FOR UPDATE` 与幂等表。
- `20261116_r82_accept_studio_invite.sql`：`accept_studio_invite`。

本审计没有运行这两份 SQL。

## 4. 实现总判

能按代码和 L1 测试确认的主链：

生豆档案与 Lot → 入库过账（待检）→ 生豆放行 → 预留/领料/退料 → 批次事件与重量 → 熟豆 Lot（pending）→ 内部杯测提交可改熟豆质量 → 配方版本 → 烘后拼配/包装 → 成品预留与出库 → 退货待检。曲线导入（Artisan CSV、Cropster xls 夹具）、RoR、HB 只读、建议引擎（描述性）、审计插入，都有对应文件。

不能当成完成的：

采购单、筛网瑕疵、CVA、ISO 制备、多评价员、熟豆分仓、调拨、门店销售、现烘、寄存、出品卡、交班、支付退款、毛利、客户价目、店员角色、备份恢复。L1 工作台是演示数据。

有代码但有正确性风险：云快照覆盖、L1 事务不回滚业务错误、幂等查在事务外、成品放行绕过杯测、本地无权限、熟豆/成品不能从流水重算。详见 `RISK-REGISTER.md`。

## 5. 十个模块（证据索引）

细表在 `feature-status-matrix.csv`。这里只钉关键符号，避免「有页面即完成」。

### 5.1 工作台

- L1/L2：`src/app/page.tsx` 渲染 `WorkbenchView`，数据来自 `src/data/workbench-demo.ts`（`WB_TODOS`、`WB_METRICS`、`WB_TREND_7D`）。有 `DemoBadge`，同时展示今日烘焙等 KPI。待包装、阈值预警不存在。
- L3：`src/app/page.tsx` 调用 `loadWorkbench` → `buildWorkbenchModel`。队列包括草稿领料、就绪、烘焙中、待补全、未提交杯测、入库草稿、批发订单、发货。排除标了 demo 的杯测与订单。仍无待包装队列和库存下限。
- `/production` 在 L1 是 `ModulePlaceholder` 链接集，不是任务台。

### 5.2 生豆与采购

- 服务：`createSupplier`、`createGreenBeanProfile`、`createGreenBeanLot`、`createGoodsReceiptDraft`、`postInventoryDocument`、`reverseInventoryDocument`、`releasePendingQuantity`（`src/services/catalog-service.ts`、`inventory-service.ts`）。
- 表：`suppliers`、`green_bean_profiles`、`green_bean_lots`（水分、密度，无筛网无瑕疵）、`inventory_documents`（类型含 goods_receipt、reversal、quality_release、reservation、roast_issue、roast_return）、`inventory_balances` 六个数、`inventory_movements`。
- API：`/api/suppliers`、`/api/green-bean-profiles`、`/api/green-bean-lots`、`/api/goods-receipts`、`/api/inventory/release`、`/api/inventory/movements`。
- 无采购订单表。成本在行上 `unit_cost_per_gram_minor`，可空。
- 测试：`inventory-posting.test.ts`、`inventory.test.ts`、`inventory-service.integration.test.ts`（过账、冲销、重算）。

### 5.3 烘焙

- 状态：`src/domain/roast-batch.ts` 的 `canTransition`。事件 `charge|tp|yellow|fcs|fce|drop`。
- 服务：`roast-service.ts` 创建、领料、开始、事件、重量、退料、完成并写 `roasted_lots`。
- 曲线：`calculateRoR`（`src/domain/ror.ts`）默认滑动窗口局部线性回归，单位 °C/min；`two_point` 为另一方法；大缺口质量标 `gap`，不填 0。`validateCurveSamples` 默认最大间隔 5 秒、尖峰 25°C、温度 0–320°C，标记而不删点。`normalizeTemperature` 支持 C/F。算法版本字符串 `curve-validation-v1`。
- 导入：`artisan-csv-parser`、`cropster-xls-parser`；原始行进 `roast_files`。
- 现场：`floor-mode.tsx`、HB 只读（`docs/machine-adapter-hb.md` 禁止 OT/PID/DWRITE 等）。
- 损耗：`calculateRoastLossRate`，测量时点 `drop|cooled|screened`。L1 无 `loss_reason`。L2/L3 有列并且服务拒绝「有损耗无原因」。
- 完成校验在领域函数里要求投入、出豆和关键事件（门店方案 §2 已引用，与代码一致）。
- 实验与建议：`experiment-service`、`suggestion-service`。建议测试锁定「不是处方」。L3 增加快照、样本资格、经验晋升（`approved_knowledge` 需要杯测和曲线证据，见合并说明与 `experience-promotion` 测试文件名）。

### 5.4 杯测与质量

- `DEFAULT_CUPPING_ATTRIBUTES` 十项，0–10，步进 0.25，求和。注释写「非官方授权模板」。
- 一个会话一个 `cupper_name`。状态 `draft|scored|submitted`。提交后不可再提交。
- `canApplyRoastedQualityChange`：改状态要确认；目标为 `released` 时必须 `cuppingComplete`。`submitCuppingSession` 把「已有评分」当作完成。
- 决策：保持待检、复测、放行、隔离、不合格。映射到 `QualityStatus`，不是第二套分数。
- 没有 CVA 四评估，没有 ISO 6668 字段，没有多评价员表。
- 成品 `releaseFinishedLotQuality` 不读杯测。演示目录在 Lot 非 released 时会调用它。

### 5.5 配方与包装

- `recipe-service`：草稿、发布、下一版本、替换草稿配料。`recipe.ts` 拒绝改动已发布且被生产引用的版本。
- 模式：烘前计划 `createPreRoastBlendPlan`，烘后 `runPostRoastBlend`，包装 `runPackagingProduction`。
- 表：`recipes`、`recipe_versions`、`recipe_ingredients`、`packaging_boms`、`packaging_bom_lines`、`packaging_materials`、`skus`、`finished_lots`、`production_runs`。
- 订单不引用配方版本。

### 5.6 库存仓储

- 生豆可用量 = released − reserved。层之和不得大于 on_hand（表约束）。
- `rebuildBalanceFromMovements` 重放生豆流水。测试比较重算与余额。
- 熟豆没有 `location_id`。成品有 `reserved_bags`。L2 本地补列 `pending_bags` 等，对应 SQL 在未执行迁移里。
- 盘点：`stocktake-service`，页面 `/commerce/stocktakes`。无 v3.3 的行版本整单回滚。
- 无调拨、无报损单、无在途、无寄存柜。
- 退货：`receiveReturnPendingQc`、`resolveReturnQc`。

### 5.7 门店

路由与表检索没有 `store_sales`、`fresh_roast_orders`、出品卡、交班、寄存。三条线都是未实现。已确认的禁止项也没有正向实现（没有支付 SDK、没有秤驱动、没有点单客户端、HB 测试覆盖的是只读帧）。

### 5.8 订单与客户

- `commerce-service`：客户、订单草稿、确认、取消、预留、出库、退货、追溯。
- 状态以 `src/domain/order.ts` 为准：`draft|confirmed|partially_shipped|completed|cancelled`。
- 行上 `unit_price_minor` 默认 0。无价目表，无顾客类型，无渠道。
- L1 `reserveFinishedGoods` 幂等查询在事务外。

### 5.9 财务

无支付、无退款、无交班、无毛利服务。`cost_entries` 表存在，没有形成「营业额 / 实收 / 退款 / 成本 / 毛利」五套定义的报表。L2 增加 `/inventory/reconciliation` 与 `/api/reconciliation/finished`（成品投入产出差异 + CSV），L3 继承。那是生产对账。

### 5.10 系统管理

- 登录：`src/middleware.ts`、`/login`、`/auth/callback`。无凭据则不强制登录（`docs/supabase-sync.md`）。
- 成员页：`/settings/studio/members`。邀请 token 哈希。
- 同步页：`/settings/sync`。
- `audit_logs` 由库存、烘焙、杯测、配方、生产、经营、盘点写入。无查询 UI。
- 导出：L3 批次列表 CSV（`roastRowsToCsv`）。没有备份恢复作业。

## 6. 重点技术结论

1. **SQLite 与 Supabase。** 无凭据走文件 SQLite（`.data/sprint1.sqlite`）。有凭据时每个请求打开内存库，拉 Postgres，跑同一套服务，再推回。领域规则只有一份，这是优点。推回方式是缺点（下条）。
2. **旧快照覆盖。** L1 `pushOwnerData` 对非 append-only 表 `upsert` 冲突即覆盖，且读请求也推。L2/L3：`shouldPushAfterRequest` 仅在 write 且角色可写时推；`studioApiRead` 不推；库存写准备走 RPC 从而不经 SQLite 推送。RPC 未部署则云端要么报错要么仍走桥，两种都不等于已经安全。append-only 用 `ignoreDuplicates`，不会用旧流水覆盖新流水，但余额行仍会被旧快照盖掉。
3. **入库/预留/出库/退货原子性。** 单进程 SQLite 有 `BEGIN IMMEDIATE`。L1 在返回 `Result.err` 时提交。L2 回滚。云端没有已部署的对应事务。
4. **多设备超卖。** 没有跨设备行锁。幂等键在 L1 成品预留上挡不住并发双插入。
5. **订单幂等。** 单据有 `UNIQUE (owner_id, idempotency_key)`。唯一约束能挡住完全相同的第二次插入，挡不住「先查没有再各自插入」的竞态，也挡不住两台设备用不同键扣同一余额。
6. **流水重算。** 生豆可以。熟豆克数与成品袋不行。重算函数若漏掉新 movement_type，会静默算错，所以新增类型必须同时改重算与测试。
7. **多工作室隔离。** RLS 文件按 `studio_id`。L1 桥按用户 id。一个工作室多个登录用户在 L1 上不是共享账本。L2/L3 桥改为 `studio_id`，仍未发布、未在真实库验证。产品已确认不做多店，但「一个工作室的多成员」已经写进迁移。
8. **RLS 与前端。** 前端不发放 service_role（有 `assertNoServiceRoleInEnv`）。本地模式等于超级用户。菜单与 RLS 不是同一套判断。
9. **质量放行绕过。** 熟豆路径有门禁。生豆路径按已确认规则不经杯测，但也不收集瑕疵。成品路径无杯测。
10. **配方与历史订单。** 配方版本锁有测试。订单没有版本快照。
11. **支付/退款/交班。** 未实现。
12. **曲线契约。** 见 §5.3。测试：`ror.test.ts` 5、`curve-validation.test.ts` 1、解析器各 2、live/import 集成各有文件。缺口与缺 BT 有分支，用例数量少，不足以覆盖全部 PRD 场景，但默认行为是「不可靠则不给 0」。

## 7. UI 一致性（静态阅读，未重新跑浏览器）

依据 `docs/design-system.md` 与 `src/app/globals.css`。令牌是暖米白背景、森林绿主色、咖啡棕、状态色。多数页面用 `tabular` 数字组件、`StatusChip`、`DemoBadge`、`min-h-11` 和边框，而不是另一套色板。`layout.tsx` 的 `themeColor: #314235` 与主色一致，属于宿主 API 例外。

具体问题：

| 位置 | 问题 |
|------|------|
| L1/L2 `workbench-view.tsx` | 三块指标卡、趋势柱、假待办。与「少无意义 KPI、少装饰卡」冲突。数据不是账本。L3 已换模型，合并时不要带回 `WB_*` |
| `src/components/suggestion/phase-compare-chart.tsx` | 柱色 `#6b6358`、`#a67c52`、`#2f4a3d`、`#d9d2c5` 写在组件内 |
| `curve-chart.tsx`、`curve-overlay-panel.tsx` | 运行时读 CSS 变量，失败时回退硬编码 hex。回退值与主题接近，仍违反「组件内不写死颜色」 |
| `flow-stage-node.tsx`、曲线高度 | `style={{}}` 用于流程图节点尺寸。主布局不是 absolute，但流程图库节点是例外，应保持局部 |
| `nav-items.ts` 的 `isNavActive` | 前缀匹配会使 `/production/roasts` 与 `/production/roasts/new` 同时亮。L3 `resolveActiveNavHref` 改为跨组最长匹配（说明与 `nav-active.test.ts`） |
| 导航信息架构 | 「曲线库」和「烘焙批次」同一 href。库存里的「熟豆」指向 `/commerce/trace`（订单追溯），不是熟豆余额。质量与配方在手机上进「更多」 |
| `/production` | 占位链接页，桌面信息密度低 |
| 登录/欢迎 L1 | 无云时文案说「演示数据」。L3 顶栏改为「离线台账」。空库与演示种子不是一回事 |
| 列表页（订单、杯测、配方、包装等） | 有行、状态、演示徽标，方向符合规范。盘点与包装仍是单页表单加列表，门店日盘不能沿用 |
| 现场 `/production/live` | 设计允许 `.floor-dark`。本审计未在设备上量 44px，代码有 `min-h-11` 类 |

未做：逐页截图。r4/r5 截图在 `docs/screenshots/`，是历史验收图，不代表 L2/L3，也不能代替本次行为核对。

## 8. 与路线图的关系

现有主链值得留。P0 是把 L3 已经写过的回滚、读不推、损耗原因、真实工作台落到发布线，并在获准前不执行 RPC。P1 补质量模型，不重写曲线。P2 补可重算的熟豆与配方快照。P3 才是 v3.3 门店。P4 才谈分列报表。支付不在这条路上。任务级验收见 `PHASE-TASKS.md`。

## 9. 本阶段交付与停止线

审计文档与统一规格写入后即停止。不进入业务编码。

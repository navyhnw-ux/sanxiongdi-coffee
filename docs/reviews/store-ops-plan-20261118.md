# 三兄弟咖啡烘焙管理平台 · 门店运营功能方案

- 文档：`store-ops-plan-20261118.md`
- 日期：2026-11-18（Asia/Shanghai）
- 状态：方案草稿，待用户拍板。本文只出方案，不改代码、不 push、不合并、不部署、不对线上库执行迁移。
- 代码依据：本地仓库副本 `/workspace/threebro/promo/app`（检出为 `dbfb768`，含 r8.2 库存 RPC 文件）；对照交付物 `/workspace/threebro/deliveries/ui-v2-p0/`（`00e6aed`，声明不改 schema / 库存核心）与 `/workspace/threebro/deliveries/ai-v12/`（`2dceacf`，新增分析快照等，未见门店销售/寄存表）。UI v2 与 AI v1.2 尚未整合，本方案接在现有库存与经营核心上，不依赖其中任何一侧单独合入。
- 既有约束仍然有效：GitHub 更新、PR、合并、部署、迁移均须用户逐次明确确认。两个仍未获准执行的迁移继续不执行：`20261116_r82_accept_studio_invite.sql`、`20261116_r82_inventory_rpc.sql`。

------------------------------------------------------------------------

## 1. 范围与非目标

本方案覆盖用户提出的四项，以及与之直接配套的基础能力：

1. 实际门店销售出库量（按杯消耗豆量 vs 零售整包，并与熟豆/成品库存扣减对齐）
2. 每日盘点（理论 vs 实盘、损耗原因、手机机边快速盘点）
3. 接入点单系统 / 称量系统（统一适配层；先 CSV / 手动导入，后接 API；称量只读采集）
4. 客人豆子寄存（买豆放店里，随时回来免费冲煮；账户、核销、剩余、赏味期提醒、客户资产不计可售）

「等等」中合理的相关能力写入第 5.6 节，标为可选，不进入 P0。

非目标：

- 不在本平台接收或处理付款、退款、分账；如需记录销售额，只记金额与渠道，不接支付通道。
- 不自动向客人或外部渠道发短信、微信、邮件或其他消息；到期提醒只出现在本系统内。
- 不把批发订单（现有 `orders` / `shipments`）硬改成按杯点单。
- 不假定已选定某家点单系统或某台秤；候选名单见附录，均标「需核实 / 待用户确认」。
- 不在本轮实施或执行任何迁移。

------------------------------------------------------------------------

## 2. 现状：已有结构（只写查到的事实）

数量口径沿用规格：整数克、整袋；过账遵循「选择 → 确认 → 校验 → 提交 → 更新库存 → 记日志」。角色现为老板 / 管理 / 烘豆师 / 只读（代码枚举 `owner` / `manager` / `roaster` / `viewer`，见 `src/lib/studio-roles.ts`）。

### 2.1 已有表与职责

| 域 | 表 | 现状要点 |
|----|----|----------|
| 仓位 | `locations` | 有编码、名称、是否默认。无仓位类型（仓库 / 门店 / 吧台），目前主要用于生豆。 |
| 生豆库存 | `green_bean_lots`、`inventory_balances`、`inventory_documents`、`inventory_document_lines`、`inventory_movements` | 按 Lot + 仓位记账；余额是投影，流水只追加；单据有草稿 / 过账 / 冲销与幂等键。单位：克。质量分层：pending / released / retest / quarantined / rejected。可用 = 已放行 − 已预留。 |
| 熟豆散豆 | `roasted_lots` | 仅 Lot 级 `on_hand_grams` + `quality_status`。无仓位余额，无 `roasted_lot_movements` 流水表。包装/拼配在 `production-service.ts` 中直接 `UPDATE roasted_lots SET on_hand_grams = on_hand_grams - ?`，不写熟豆流水。 |
| 包装成品 | `products`、`skus`（`net_weight_grams`，单位默认「袋」）、`finished_lots`、`finished_lot_movements` | 单位：袋。SQLite 已有质量分层与 `reserved_bags`；Postgres 的分层列写在未执行的 `20261116_r82_inventory_rpc.sql` 中，`20261115_sprint6_orders.sql` 只加了 `reserved_bags`。这是已知 schema 漂移，实施前门店功能前须对齐，但仍须用户确认才执行迁移。 |
| 生产转换 | `production_runs` / `production_inputs` / `production_outputs`、`packaging_boms` | 包装会扣散豆克数、扣包材、产出成品袋。这是「散豆 → 整包」的既有路径，可复用思路做「拆包上吧台」，但当前不是门店销售。 |
| 批发经营 | `customers`、`orders`、`order_items`、`finished_lot_reservations`、`shipments`、`shipment_lines`、`sales_returns`、`sales_return_lines` | 按客户 + SKU + **袋**。流程：确认订单 → 预留已放行成品 → 出库扣实物并释放预留；支持部分出库；退货先待检，不自动回可售。`customers` 现有字段为编码、名称、`contact_note`，无单独电话字段。 |
| 盘点 | `stocktakes`、`stocktake_lines` | 表结构已支持 `item_kind`：`finished_lot` / `roasted_lot` / `green_bean_lot`，行上可写 `location_id`、`system_qty`、`counted_qty`、`variance`、`reason`。领域规则：差异 = 实盘 − 账面；有差异必须填原因；仅草稿可过账；过账写调整流水，禁止直接覆盖余额。 |
| 审计 | `audit_logs` | 过账动作已写审计。Postgres 侧业务表普遍加了 `studio_id`（`20261115_studios_members.sql`）。 |

r8.2 已实现、**仍不对线上 apply** 的库存 RPC 覆盖：生豆入库/冲销、质量放行、预留、烘焙领退料、完成烘焙、拼配、包装、成品预留、发货出库、退货质检。其中**没有**盘点过账 RPC，也没有门店销售或寄存 RPC。

### 2.2 已有页面与实现缺口

- 导航（ui-v1 与 UI v2 P0 均保留）：库存下有生豆、熟豆/成品、单据/流水、盘点、成品对账；经营下有订单、发货/出库、退货。
- 盘点页 `/commerce/stocktakes`：服务与表单目前只做**成品袋**盘点。`stocktake-form.tsx` 创建后立即过账，且请求体写死 `isDemo: true`。表结构里的熟豆/生豆行、按仓位盘点、每日门店盘点，均尚未落地。
- 出库页走的是批发发货（`postShipment`，`finished_lot_movements.movement_type = 'shipment'`），没有按杯销售、没有门店零售整包的独立单据。
- 未见饮品配方 / 单杯克数、点单导入、称量采集、寄存账户等相关表或页面。
- 未见焙烤日、包装日、保质期、赏味截止日字段（`roasted_lots` / `finished_lots` / `roast_batches` 主要用 `created_at`）。提醒若要做，需新增明确日期字段，不能把「行业常见赏味窗口」写成实测值。

### 2.3 对门店功能的关键含义

现有库存核心适合「烘焙工坊 + 批发袋装出库」，还不能直接表达「工坊与门店分仓、按杯耗豆、客人豆另账」。若把门店扣减直接打在 `roasted_lots.on_hand_grams` 上、且不补流水，会放大已有缺口，盘点和销售对不上。本方案把「熟豆按仓位记账 + 熟豆流水」视为门店功能的前置补齐，而不是另起一套库存。

------------------------------------------------------------------------

## 3. 设计原则

1. 接在现有结构上：批发订单继续用 `orders` / `shipments`；门店销售用新单据，过账进入同一套余额与流水，不平行做第二本账。
2. 库存变更一律走：选择对象与数量 → 操作者确认 → 校验质量/可用/幂等 → 提交 → 更新余额投影 → 追加流水并写 `audit_logs`。已过账单据不可删除，错误用反向流水或冲销单据修正。
3. 可售库存与客户资产严格分开。寄存豆实物可在门店仓位，但可用可售数量不计这部分。
4. 理论消耗只来自已过账的销售/核销/调拨/拆包，不用 AI 估计，不拿未过账草稿参与盘点账面。
5. 点单与称量只通过适配层进入；适配器只产生「待确认的出库/核销草稿」，人确认后才过账。称量默认只读采集，不自动改库存。
6. 手机端（390 宽）单列、底部主操作、触控目标 44px（`min-h-11`）。不自动对外发消息。不处理付款。
7. 新表带 `owner_id`、`studio_id`，数量用整数克或整袋，过账带幂等键。迁移草案仅供评审，执行须另获确认。

------------------------------------------------------------------------

## 4. 复用、扩展、新增

### 4.1 复用（不改核心语义）

- `locations`、`customers`、`products`、`skus`、`roasted_lots`、`finished_lots`
- `stocktakes` / `stocktake_lines` 及 `calculateStocktakeVariance` / `assertStocktakePostable`
- `finished_lot_movements`、`audit_logs`、现有幂等与草稿-过账状态机
- 批发 `orders` / `shipments` / `sales_returns`（袋装对外销售继续走这里）
- 包装生产思路（散豆克数 ↔ 成品袋），用于「拆包上吧台」
- 角色与 RLS 模式（工作室成员 + 写权限网关）
- 成品对账页的「投入 / 产出 / 损耗 / 差异」思路，门店日报可并列，不替换

### 4.2 扩展（最小必要）

- `locations`：增加 `location_kind`（建议：`warehouse` / `store` / `bar` / `custody`），以及可选的上级仓位（门店下的吧台）。
- `stocktakes`：增加盘点范围（`scope_kind`：门店日盘 / 工坊全盘）、`location_id`、盘点人、班次日期。把服务从「只处理成品袋 + 创建即过账」改回符合规则的草稿 → 确认 → 过账；同时补齐熟豆/生豆行的过账（今日盘点页不可再写死 `isDemo: true`）。
- `customers`：可选增加用于寄存查找的联系方式（如规范化手机号），字段可空；用途仅内部查找，不对外发送。
- `roasted_lots` / `finished_lots`：可选增加 `roasted_on`、`packed_on`、`best_before_on`（日期，可空）。未填就显示「未登记」，不用默认行业天数填实。
- `finished_lots` 若要做门店与工坊分仓，需补「成品按仓位余额」；否则整包零售无法区分「还在工坊」和「已到门店」。

### 4.3 新增（核心缺口）

- `roasted_lot_balances`（Lot + 仓位的克数余额）与 `roasted_lot_movements`（只追加）。`roasted_lots.on_hand_grams` 改为各仓位合计投影，并可用流水重算，对标生豆的 `inventory_balances` + `inventory_movements`。
- 门店销售单及行项目、饮品出品卡（每杯克数或每杯对应 SKU）。
- 点单导入批次、外部商品映射、称量设备与只读读数。
- 寄存账户、寄存持有（按 Lot / 克或按杯剩余）、寄存流水。
- 可选：店员角色（见拍板问题）。在未拍板前，门店写操作暂复用「管理」或单独授权，不擅自改四角色枚举。

### 4.4 明确不复用的做法

- 不把按杯销售塞进 `order_items.quantity_bags`。
- 不把寄存剩余写进 `finished_lots.on_hand_bags` 或可售余额。
- 不在盘点过账时直接 `UPDATE` 余额而不写流水。
- 不把未执行的 r8.2 RPC 当作已在线上可用。

------------------------------------------------------------------------

## 5. 功能方案

### 5.1 仓位、调拨与拆包（门店账的基础）

先能说清豆子在哪里，销售和盘点才有意义。建议默认仓位：工坊仓、门店仓、吧台（开袋后的待冲煮散豆）、寄存柜（客户资产实物位置，可与门店同址但逻辑隔离）。

三条基础单据，均走标准过账流程：

1. **工坊 → 门店调拨**：成品袋或熟豆散豆。源仓不足则失败；目标仓增加；两边写流水。
2. **拆包上吧台**：门店成品 1 袋出库 + 吧台按该 SKU `net_weight_grams` 增加散豆（损耗另记，不暗扣）。用于「整包装到店，开袋做杯售」。
3. **工坊散豆直接调入吧台**：若门店杯售用的是未包装熟豆，走这条，不经过成品袋。

采用哪几条，见拍板问题 5。P0 至少落地与实际作业相符的一条，并保留另一条的数据位置以免返工。

### 5.2 门店销售出库

分两种出库，必须在单据行上标明，不得混成一个「销量」数字：

| 类型 | 扣减对象 | 数量 | 流水 |
|------|----------|------|------|
| 零售整包 | 门店仓位上已放行、未预留的 `finished_lots` | 整袋 | `finished_lot_movements`，建议 `movement_type = 'store_sale'` |
| 按杯消耗 | 吧台（或门店散豆仓）已放行 `roasted_lots` | 整数克 | `roasted_lot_movements`，建议 `movement_type = 'store_cup_sale'` |

按杯克数来源：饮品出品卡（`drink_recipes`）。每张出品卡绑定一个内部饮品 / 外部点单品名，指定默认克数、所用熟豆 Lot 或产品（例如某支拼配的吧台豆）。出品卡克数由人工维护，系统不填「行业平均值」。实际出杯允许在确认页改克数，但须留下改动原因。

销售单生命周期：`draft` →（校验）→ `posted`。支持冲销（反向流水）。可记录销售金额、渠道（堂食 / 自提 / 外卖平台等），**不调用支付**。同一外部订单号 + 渠道作为幂等键，防止 CSV 重复导入导致二次扣库存。

与批发出库的关系：批发继续预留 + 发货；门店销售默认不走预留（即时扣减），避免吧台作业被预留流程拖慢。若同一成品 Lot 既批发又零售，可用量仍是「已放行 − 已预留」；门店扣减不得吃到批发预留。

「实际门店销售出库量」日报：按日、按仓位汇总整包袋数、按杯克数、对应饮品杯数、以及这些已过账数量应形成的理论库存。该理论值即次日盘点的账面。

### 5.3 每日盘点

在现有 `stocktakes` 上做门店日盘，不另起盘点账本。

流程：选择仓位与盘点日 → 系统按已过账流水生成账面行（理论库存）→ 店员逐行录入实盘（支持只盘有货行、支持跳过并标记未盘）→ 自动算差异 → 有差异必须选原因 → 管理或获授权角色确认 → 过账生成调整流水。

建议原因枚举（可在设置中增补，过账后不可改历史项）：冲调损耗、洒豆/报损、样品/自用、拆包损耗、未及时出库的销售、寄存未登记或误计入可售、称量误差、盘点录入错误、其他（须填说明）。

手机机边：单列清单，每行显示品名、Lot、账面、实盘输入、差异；底部「保存草稿」与「提交确认」。触控 44px。实盘可用手动输入；P1 可从只读称量填入，仍须人确认。不允许「创建即过账」。全盘（工坊生豆 + 熟豆 + 成品）仍走现有盘点入口，与门店日盘共用表、用 `scope_kind` 区分。

账面必须是「盘点时刻的系统数量」。若盘点过程中又过账了销售，提交时应拒绝或提示重新取账面，避免用过期理论值调库存。

### 5.4 点单系统 / 称量系统接入

统一适配层，分三步，不绑定未确认品牌：

```
外部订单或秤读数
    → 适配器（CSV / 手动 / 日后 API）标准化为内部事件
    → 映射到出品卡或 SKU（未映射则停在待配对，不扣库存）
    → 生成门店销售草稿
    → 人确认后过账
```

**P0：CSV / 手动导入。** 模板字段建议：营业日、外部订单号、时间、商品名称 / 编码、数量、规格（杯或袋）、可选金额、渠道。导入只产生草稿与未映射清单。手动补录给没有点单系统或系统故障时使用。

**P1 及以后：官方 API / 推送。** 仅在用户指定系统并完成授权后实现某一个适配器。国内常见候选及接入方式见附录，均为「需核实」，不表示已对接或已确认本店在用。接入时只拉订单与商品，不代收付款。凭证不入库、不进截图、不进方案附件。

称量设备：只读采集。读数写入 `scale_readings`（设备、时间、克数、操作者、可选关联草稿行），由店员点「采用此读数」后填入销售、盘点或寄存核销的确认页。系统不因读数自动过账，也不向秤下发生产控制指令（去皮等设备本地操作不在本方案范围；若未来要写指令须另批，默认不做）。

浏览器限制（风险，需按实机核实）：Web Bluetooth / Web Serial 在桌面 Chrome 等环境较常见，iOS Safari 对 Web Bluetooth 支持不可假设为可用。P1 应先确认秤型号与门店用机（iPhone / Android / 店内电脑），再决定是浏览器直连还是小型采集助手。

### 5.5 客人寄存豆

业务含义（按用户原话）：客人买本店的豆，实物放在店里；何时想喝再来，店内免费冲煮。

建议闭环：

1. **开户**：复用并扩展 `customers`。一个客人在一个工作室一个寄存账户（可按店仓位再分，若多店见可选功能）。
2. **收存**：必须先有一笔已过账的销售（门店整包或指定克数）。销售扣可售库存；同时在寄存持有中增加客户资产，实物落入 `custody` 仓位。不得「只从可售挪到寄存」而不记录销售——那会把已售豆继续算成公司存货。
3. **持有**：按来源 Lot 记账（保留批次与烘焙/包装日，便于赏味提醒），数量以整数克为账本单位。若拍板按杯核销，出品卡把杯换算成克后再落账，账户页同时显示剩余克数与「按当前出品卡大约可做多少杯」。
4. **不计可售**：寄存持有不进入 `released − reserved`，不出现在可售列表、批发预留和零售整包可卖数中。盘点时寄存柜单独成行，差异不得用可售豆自动填平。
5. **核销（免费冲煮）**：选择账户与持有 Lot → 按杯或按克输入 → 校验剩余与赏味提示 → 店员确认（P1 可加客人确认）→ 扣减持有、写寄存流水、吧台实物减少。不产生收款。核销记录必含：时间、店员、账户、Lot、克数、若按杯则出品卡与杯数、是否已请客人确认。
6. **提醒**：按持有的 `best_before_on` 或（若无）按已登记烘焙日起算的工作室规则，在工作台标出即将到期 / 已过期。规则阈值由人工配置。只在系统内展示，不自动联系客人。过期后默认仍允许核销，但须二次确认并记录；是否禁止核销见拍板问题。
7. **退回或带走**：可选单据，将剩余实物交还客人并清零持有；这不是退货回可售。若客人不要了并同意转赠/报损，须单独原因，不得默认可售。

客人确认（P0 可先不做，列为拍板项）：例如核销时店员出示确认页，客人在店内设备上点确认，或留下签名/核销码。不做自动推送。未启用前，以店员确认 + 流水为准。

### 5.6 可选相关功能（非 P0）

- 班次交接盘点（开班/收班，复用盘点表加 `shift`）。
- 多门店：仓位已按店拆分，账户是否跨店通用另定。
- 报损 / 样品独立快速单据（与盘点原因区分，班中即可过账）。
- 客人仅店内只读查询剩余（须另谈身份核验，不做对外营销消息）。
- 外卖平台订单与堂食分渠道报表（仍只记录，不接支付）。
- 称量读数用于核销与日盘自动填入。
- 与现有成品对账打通「门店理论消耗 vs 实盘」周报。
- 开袋后剩余整包皮重/袋数辅助，不替代克数账本。

------------------------------------------------------------------------

## 6. 数据表草案（供评审，不是可执行迁移）

命名与类型对齐现有风格：`id text`，`owner_id`，`studio_id`，整数克/袋，`timestamptz`，幂等键唯一。下列为草案，实施时再写成 migration，且须用户确认后才可执行。

**扩展现有表**

```text
locations
  + location_kind TEXT  -- warehouse | store | bar | custody
  + parent_location_id TEXT NULL REFERENCES locations(id)

stocktakes
  + scope_kind TEXT     -- store_daily | warehouse_full
  + location_id TEXT NULL REFERENCES locations(id)
  + counted_on DATE
  + counted_by_member_id TEXT NULL

customers
  + phone_normalized TEXT NULL   -- 仅内部查找，可空

roasted_lots / finished_lots
  + roasted_on DATE NULL
  + packed_on DATE NULL
  + best_before_on DATE NULL
```

**新表：熟豆分仓与流水（补齐核心缺口）**

```text
roasted_lot_balances
  id, owner_id, studio_id
  roasted_lot_id → roasted_lots
  location_id → locations
  on_hand_grams INT >= 0
  UNIQUE (studio_id, roasted_lot_id, location_id)

roasted_lot_movements          -- 只追加，禁止改删
  id, owner_id, studio_id
  roasted_lot_id, location_id
  movement_type                -- transfer_out/in, pack_issue, unpack_in,
                               -- store_cup_sale, deposit_in, deposit_redeem,
                               -- stocktake_adjust, reversal, ...
  direction                    -- in | out
  quantity_grams INT > 0
  quality_status
  balance_after_on_hand
  reference_type, reference_id
  notes, created_at
```

成品若分仓，对称增加 `finished_lot_balances`（按袋），或先在调拨/零售过账中明确 location 并在流水里记下仓位，再投影。推荐与熟豆同样做余额表，避免只记在流水里无法快速校验。

**新表：出品卡与门店销售**

```text
drink_recipes
  id, owner_id, studio_id
  code, name
  default_dose_grams INT > 0
  product_id / 默认 roasted 产品策略（实施时再定：固定 Lot 或按产品选最旧可售 Lot）
  active, notes

store_sales
  id, owner_id, studio_id, location_id
  code, status                  -- draft | posted | reversed
  sold_on, channel              -- walk_in | takeaway | imported | ...
  external_source, external_order_no
  idempotency_key
  payment_note                  -- 只记录，不处理支付
  posted_at, created_by, notes

store_sale_lines
  store_sale_id, line_no
  line_kind                     -- retail_bag | cup
  sku_id NULL, finished_lot_id NULL
  drink_recipe_id NULL, roasted_lot_id NULL
  quantity_bags INT NULL
  quantity_cups INT NULL
  quantity_grams INT NULL
  unit_price_minor INT NULL     -- 可空；不表示已收款
```

**新表：适配层**

```text
external_item_maps
  studio_id, source, external_item_code / external_item_name
  maps_to                       -- drink_recipe | sku
  drink_recipe_id NULL, sku_id NULL
  UNIQUE (studio_id, source, external_item_code)

pos_import_batches
  id, studio_id, source, filename, status  -- received | mapped | posted | rejected
  row_count, imported_by, created_at

pos_import_lines
  batch_id, raw_json, map_status, store_sale_id NULL, error_text

scale_devices
  id, studio_id, name, connection_kind  -- ble | usb_serial | usb_hid | manual
  model_note                            -- 用户确认后的型号，未确认不填品牌假定
  active

scale_readings
  id, device_id, read_at, grams, operator_member_id
  used_in_type, used_in_id NULL         -- 只读；被哪张草稿采用
```

**新表：寄存**

```text
bean_deposit_accounts
  id, owner_id, studio_id, customer_id
  home_location_id                      -- 通常为 custody 仓
  status                                -- active | frozen | closed
  UNIQUE (studio_id, customer_id)

bean_deposit_holdings
  id, account_id
  roasted_lot_id NULL, finished_lot_id NULL, sku_id NULL
  location_id
  remaining_grams INT >= 0
  roasted_on, best_before_on
  source_store_sale_id                  -- 收存来源销售
  -- 不参与可售汇总

bean_deposit_transactions
  id, account_id, holding_id
  tx_type                               -- intake | redeem | return_to_guest | adjust | reversal
  direction, quantity_grams
  quantity_cups NULL, drink_recipe_id NULL
  staff_member_id
  guest_confirmed_at NULL, guest_confirm_method NULL
  scale_reading_id NULL
  balance_after_grams
  idempotency_key, notes, created_at
```

过账顺序示例（寄存收存）：校验销售单已过账且未重复收存 → 可售已扣（或与销售同一事务）→ 增加 holding → 实物流水从可售仓转入 custody → 审计日志。核销同理，只动 holding 与 custody 实物，不动可售。

------------------------------------------------------------------------

## 7. 关键页面

均为内部工作台页面，遵循现有 UI 规范（桌面 1440 / 手机 390，单列 + 底部主操作，44px 按钮）。建议挂在「经营」下新增「门店」分组，不冲淡烘焙工作台。

| 页面 | 主要作用 | 优先 |
|------|----------|------|
| 门店工作台 `/store` | 今日已过账整包/杯数/克数、待确认导入草稿、寄存即将到期、待日盘 | P0 |
| 门店销售录入 `/store/sales/new` | 选手动整包或按杯、Lot、数量、确认过账 | P0 |
| 销售单列表与详情 | 冲销、追溯到流水与 Lot | P0 |
| 导入待确认 `/store/imports` | 上传 CSV、映射商品、逐单或批量确认 | P0 |
| 出品卡设置 | 维护每杯克数与默认豆 | P0 |
| 调拨 / 拆包 | 工坊与门店、整包与吧台之间的确认过账 | P0 |
| 门店日盘 `/store/stocktakes/new` | 机边实盘、差异原因、提交待确认；管理确认过账可同页分步 | P0 |
| 寄存账户列表 / 详情 | 开户、剩余、流水、到期标记 | P0 |
| 收存与核销确认页 | 底部主按钮「确认收存 / 确认核销」 | P0 |
| 称量采集页 | 连接设备、显示只读克数、采用到当前表单 | P1 |
| 外部商品映射 | 点单品名 ↔ 出品卡 / SKU | P1（P0 可内嵌在导入页） |
| 门店日报 | 理论消耗 vs 实盘 vs 原因汇总 | P1 |

只读角色可看工作台、日报、账户剩余，不能过账。配方详情权限维持现状（只读不可见配方明细）；出品卡是门店出品用量，不是烘焙配方，可见范围在实施时单独设定，默认店内写操作角色可见。

------------------------------------------------------------------------

## 8. 分期

### P0 — 能在店里手工把账做对

- 仓位类型 + 至少一条实际采用的调拨/拆包路径。
- 熟豆分仓余额与熟豆流水（并约定现有包装扣减改为走流水，避免两套写法）。
- 门店销售：整包与按杯手工过账；出品卡；销售日报（已过账口径）。
- 每日盘点：复用 `stocktakes`，手机机边草稿 → 原因 → 确认过账；修掉当前「仅成品 + 创建即过账 + isDemo 写死」对门店场景的阻碍（仅在获准开发后改代码）。
- 寄存：开户、从已过账销售收存、按已拍板的方式核销、剩余查询、系统内到期标记、不计可售。
- CSV / 手动导入适配器与幂等；未映射不扣库存。
- 权限：在现有四角色上先让老板/管理过账；烘豆师是否可做门店过账默认沿用 `canWriteBusiness`（即可写），若用户选择新增店员角色则另行收缩。
- 不做：支付、对外消息、API 自动拉单、称量直连、客人确认。

### P1 — 少录入、少差错

- 用户确认后的一家点单系统 API / 推送适配器（仍先出草稿再过账）。
- 称量只读采集（按确认的型号与连接方式）。
- 核销/盘点采用秤读数；可选客人确认。
- 报损/样品快速单；日盘与理论消耗周报。
- 若拍板：店员角色与权限矩阵。
- 盘点过账纳入与 r8.2 同类的原子写路径规划（仍须单独确认迁移）。

### P2 — 加宽，不先做

- 更多点单品牌适配器、多门店、班次盘点、客人只读查询、渠道报表深化、开袋辅助。
- 任何自动联系客人的能力默认不做，除非将来单独授权。

------------------------------------------------------------------------

## 9. 角色与权限（含待拍板的店员角色）

| 动作 | 老板 | 管理 | 烘豆师（现状：可写业务） | 只读 | 店员（待拍板） |
|------|------|------|--------------------------|------|----------------|
| 看门店工作台 / 日报 / 寄存剩余 | 是 | 是 | 是 | 是 | 是 |
| 手工销售、导入确认、核销、日盘录入 | 是 | 是 | 默认是，可再收 | 否 | 建议是 |
| 日盘差异过账、冲销、调拨出工坊 | 是 | 是 | 建议否或仅工坊侧 | 否 | 建议否 |
| 出品卡维护、商品映射 | 是 | 是 | 建议否 | 否 | 否 |
| 改成员、看烘焙配方明细 | 维持现状 | 维持现状 | 维持现状 | 否 | 否 |

未批准新角色前，不改 `StudioRole` 枚举。

------------------------------------------------------------------------

## 10. 风险

1. **熟豆无流水、无分仓** 是最大结构性风险。若不先补齐就按杯扣 `on_hand_grams`，门店账与包装扣减会互相覆盖，日盘无法追溯。
2. **Postgres 与 SQLite 成品质量分层不一致**，且 r8.2 库存 RPC、邀请函迁移仍未获准执行。门店功能若依赖成品分层或云端原子过账，须先单独确认迁移对齐，不能把本方案当作执行授权。
3. **导入重复或映射错误** 会造成重复出库或扣错豆。必须靠外部订单号幂等、未映射不入账、只过账已确认草稿。
4. **寄存误计入可售** 会把客户的豆卖掉。查询、预留、零售、盘点、对账都必须排除 custody / holdings。
5. **单位混用**：袋与克、杯与克。账本只记整数克或整袋；杯是显示与核销输入，换算必须来自出品卡。
6. **称量接入受操作系统与浏览器限制**，型号协议不统一（有的有公开 BLE 协议，有的专有）。未确认型号前不得开工直连。
7. **点单开放平台** 常需开发者资质、商家授权、可能收费，接口范围以对方当时文档为准，附录信息会过时。
8. **盘点过程中的并发销售** 会导致账面过期。提交时须重新校验或锁定策略。
9. **联系方式与导入订单中的个人信息** 只用于店内查找与对账，不展示在对外内容，不自动发送。
10. UI v2 与 AI v1.2 尚未整合。本功能应落在库存/经营核心上，实施时选定经用户确认的代码基线，避免在未整合分支上各做一份。

------------------------------------------------------------------------

## 11. 需用户拍板的问题

尽量只保留会改变数据模型或 P0 范围的问题：

1. **现在门店用的是哪家点单 / 收银系统？** 没有、只导出 Excel/CSV，还是已在用某一家（例如美团收银、客如云、银豹、二维火、哗啦啦，或其他）？未确认前 P0 只做 CSV / 手动，不开发 API。
2. **称量设备的型号和连接方式？** 不称、只口报到系统，还是蓝牙秤 / USB 秤？请提供具体型号。未确认前 P0 不做设备直连。
3. **寄存核销按杯还是按克？** 按杯则必须先维护出品卡克数，剩余同时显示克与大约杯数；按克则以秤或手输克数为准。也可「默认按杯，允许改为按克」。
4. **寄存是否有期限？** 例如按最佳赏味日只提醒但仍可冲煮、到期须二次确认、或到期不可核销。另外，收存后是否允许客人把剩余带走。
5. **杯售的豆子从哪来？** 门店开零售袋上吧台、工坊散豆直接调到吧台，还是两种都有？这决定 P0 先做拆包还是调拨。
6. **是否新增「店员」角色？** 若不增，店员只能用「管理」或「烘豆师」账号，权限会偏大或偏小。
7. **核销时是否必须客人当面确认？** 还是 P0 先店员确认并记流水即可。
8. **目前是一个门店还是多个店仓？** 若只是「工坊 + 一个店」，P0 按单店设计，多店账户是否共用留到 P2。

------------------------------------------------------------------------

## 12. 附录：点单与称量候选（需核实，待用户确认）

下列仅说明「国内常见系统存在开放接口或常见连接方式」，**不表示本店已使用，也不表示接口免费、稳定或许可我们调用**。实施前以用户指定系统的当时官方文档与授权为准。

### 12.1 点单 / 收银（API 均为需核实）

| 系统 | 公开资料中的接入线索 | 来源 |
|------|----------------------|------|
| 美团餐饮 / 美团收银开放平台 | 有订单查询类接口（含 POS / 店内订单相关文档，部分标注需业务授权；旧店内列表接口有废弃说明） | https://developer.meituan.com/docs/api/rms-pos-api-v2-poi-orders-ids-query ；https://developer.meituan.com/docs/api/waimai-order-queryById |
| 客如云 | 官方开放平台：注册认证、创建应用、申请方案、商家授权后联调；方案含点餐推单与报表等 | https://open.keruyun.com/docs/zh/ |
| 二维火 | 官方开放平台介绍：订单列表/详情、营业数据、菜品、消息推送等；须开发者认证与商家授权 | https://2dfire.com/open-platform.html |
| 银豹（PosPal） | 官方开放平台列有销售单据、订单推送、盘点等 API；博客称需申请 appId/key，接口可能按年收费（需向对方核实） | https://pospal.cn/openplatform/openplatform.html ；https://blog.pospal.cn/kb/281 （文中日期 2026-01-26） |
| 哗啦啦 | 第三方目录称其开放平台覆盖到店、外卖、零售、报表等；官方入口与权限未在本次逐页核完 | 需核实官方文档；间接提及：https://www.explinks.com/api/scd2024032640121a1388c3 |
| 仅 Excel / 后台导出、自建小程序、其他品牌 | P0 用 CSV / 手动即可 | 以实际导出列为准 |

P0 不开发以上 API。即使用户选定一家，也先做映射与草稿确认，再写该适配器。

### 12.2 称量（需核实型号）

| 连接方式 | 说明 | 来源 / 备注 |
|----------|------|-------------|
| 蓝牙 BLE | 咖啡秤常见。泰摩 Black Mirror 系列有公开 BLE 协议（服务 `0xFFF0` 等） | https://github.com/TIMEMORE-COFFEE/open-scale-protocol/blob/main/Timemore%20Black%20Mirror%20SCALE%20BLE%20Protocol.md |
| 蓝牙 BLE（专有协议） | 如 Acaia Pearl 手册写明 Bluetooth 4.0；完整 GATT 协议是否官方公开需按型号核实，不能假设与 Lunar 第三方库相同 | https://cdn.acaia.co/web/2026_doc/manual/Pearl/Pearl_MAN_AE10F20003_CN.pdf |
| Web Bluetooth | 浏览器可在用户授权后连接 BLE GATT；并非所有手机浏览器可用，须实机核实 | https://webbluetoothcg.github.io/web-bluetooth/ |
| USB 串口 / USB HID | 部分商用计数秤走串口或 HID；浏览器端或需 Web Serial，或用店内电脑采集助手。具体报文按型号核实 | 需核实 |
| 不连接，只口报 | 手输克数，P0 即可 | — |

秤在本系统中只提供只读克数，过账仍由人确认。

------------------------------------------------------------------------

## 13. 建议的下一步（仍须用户确认后才开发）

1. 用户回答第 11 节拍板问题。
2. 指定实施所基于的代码基线（须用户确认；本方案不挑选并合并 UI / AI 分支）。
3. 获准后再写正式 migration 与交互稿；migration 执行、push、部署仍逐次确认。
4. 在此之前不改仓库、不碰线上库。


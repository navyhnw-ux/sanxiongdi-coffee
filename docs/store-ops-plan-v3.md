# 三兄弟咖啡烘焙管理平台 · 门店运营功能方案 v3

- 文档：`store-ops-plan-v3-20261118.md`
- 基于：`/workspace/threebro/reviews/store-ops-plan-v2-20261118.md`（v2 保留不改）；v1 仍保留。
- 日期：2026-11-18（Asia/Shanghai）
- 状态：已并入第二轮拍板，可作为 P0 开工规格。本文只出方案，不改代码、不 push、不合并、不部署、不对线上库执行迁移。
- 代码依据与 v2 相同：本地副本 `/workspace/threebro/promo/app`（`dbfb768`，含 r8.2 库存文件）；对照 `/workspace/threebro/deliveries/ui-v2-p0/`（`00e6aed`）与 `/workspace/threebro/deliveries/ai-v12/`（`2dceacf`）。UI v2 与 AI v1.2 尚未整合。本功能接在现有库存、烘焙批次与经营核心上，不依赖其中一侧单独合入。
- 既有约束仍然有效：GitHub 更新、PR、合并、部署、迁移须用户逐次明确确认。两个仍未获准执行的迁移继续不执行：`20261116_r82_accept_studio_invite.sql`、`20261116_r82_inventory_rpc.sql`。获准开发后，本方案中的新表也须另写成 migration，再单独确认后才能执行。

相对 v2 的主要变化：门店整包销售与成品分仓升为 P0 必做；新增「生豆现烘」闭环（复用烘焙批次与生豆流水，不碰机台控制）；寄存保质期 300 天、每 30 天系统内循环提醒（不再把天数留空）；出品卡新建默认 18g，可按出品调整。

------------------------------------------------------------------------

## 0. 已拍板结论

含 2026-11-18 两轮拍板，以本表为准；与 v2 冲突的以本文为准。

| 问题 | 结论 | 对方案的约束 |
|------|------|----------------|
| 点单 / 收银 | 暂时没有，手工记 | P0 只做手工录入与 CSV 导入。接口适配层只留事件形状，不实现品牌 API。 |
| 称量设备 | 不接秤 | P0、P1 不做称量。称量仅更后期可选。 |
| 寄存怎么扣 | 默认按杯，可改按克 | 换算源为出品卡克数，过账快照。账本只记整数克。 |
| 寄存保质期 | **300 天** | `到期日 = 起算日 + 300`。起算日默认烘焙日（`roasted_on`），可配置为包装日或收存日。到期后仍可冲，须勾选「已过期仍核销」。可改配置，但本轮以 300 为默认值写入设置，不再留空。 |
| 寄存提醒 | **每 30 天提醒一次** | 系统内循环提醒（按收存日起算每满 30 天一轮），不对外发消息。与保质期提醒同时存在：未过期看 30 天周期，已过期以过期标记优先，仍可冲。 |
| 每杯克数 | **默认 18g**，可按出品调整 | 工作室默认与新建出品卡默认均为 18。已建出品卡可改；已过账单据不回写。 |
| 杯售豆来源 | 工坊散豆调到吧台 | 不做拆零售袋上吧台。 |
| 门店整包 | **卖整包熟豆** | P0 必须做成品分仓：工坊 → 门店成品仓调拨，门店整包销售出库。 |
| 生豆现烘 | **卖**（现场或预约） | 客人选生豆与生豆克数 → 销售/预订单 → 预留生豆 → 生成烘焙批次 → 完成后熟豆归客户 → 交付或转寄存。失重按实际投豆与出豆记录。复用现有烘焙批次、领退料与生豆流水。不向机台发控制指令。 |
| 现烘计价口径 | 方案默认：**按生豆克数**售卖与预留 | 客人获得烘焙完成后的实际出豆克数；失重如实记录，不用预估失重扣库存或充得出豆。若以后要改成「承诺熟豆克数再结算」，另开变更，不在本 P0。 |
| 店员角色 | 要加 | `staff` / 店员。烘焙配方对店员不可见。 |
| 寄存核销确认 | 店员确认并留记录 | 不需要客人当面确认。 |
| 规模 | 工坊 + 一个门店 | 不做多店。逻辑仓位必须拆开（吧台、门店成品、寄存柜不可混账）。 |

------------------------------------------------------------------------

## 1. 范围与非目标

### 1.1 P0 交付

1. 熟豆按仓位记账，补齐熟豆流水；现有包装/拼配扣减改为走同一套流水。存量熟豆期初入工坊仓。
2. 工坊散豆 → 门店吧台调拨。
3. **成品分仓**：存量成品期初入工坊仓；工坊 → 门店成品仓整包调拨；门店整包销售出库。批发预留视为占用工坊仓，不得把已预留袋调走或在门店卖掉。
4. 门店按杯销售（吧台散豆）；手工录入与 CSV 导入（导入只出草稿）。
5. 每日盘点：吧台散豆、门店成品、寄存柜；理论 vs 实盘、原因、手机草稿，管理确认后过账。
6. 客人寄存：从已过账销售（含整包、以及现烘完成后转存）收存；默认按杯核销（可改按克）；保质期 300 天；每 30 天系统内循环提醒；过期可冲须勾选；客户资产不计可售。
7. 出品卡：新建默认 18g，可改。
8. 店员角色与权限。
9. **生豆现烘（完整闭环，见第 5.5 节）**：下单（现场/预约）→ 确认预留生豆 → 生成并挂接烘焙批次 → 烘豆师按现有流程领料、烘焙、完成（手录投豆/出豆，不控机）→ 记录失重 → 熟豆归属客户（不计可售）→ 店员交付或转寄存。取消未领料订单则释放预留。

### 1.2 P1（仍不接秤、不接点单 API）

- 门店日报（理论消耗 vs 实盘 vs 原因）、班中报损/样品单、寄存剩余带走（若 P0 未做完）。
- 现烘预约日历 / 烘豆师待烘队列的专门视图（P0 可在现有烘焙批次列表上用「现烘」标记筛选）。
- 现烘展示用的「预计出豆」（按可配置预估失重率计算，仅展示，不记账）。
- 现烘完成后如需再包装成零售袋再交付（可选）。
- 盘点过账纳入与 r8.2 同类的原子写路径规划（迁移须另确认）。

### 1.3 非目标

- 不接收或不处理付款；金额只记录。
- 不自动向客人发短信、微信、邮件或其他外部消息。
- 不把批发 `orders` / `shipments` 改成按杯或现烘单。
- 不对接点单 API；不连接秤；不拆零售袋补吧台；不开放多店。
- **不向烘焙机发送或代发任何控制指令**；现烘只创建/挂接批次并走现有人工记录。
- 不在本轮执行迁移或改代码。

------------------------------------------------------------------------

## 2. 现状摘要（只写已查到的事实）

与 v1/v2 一致，要点如下，现烘设计必须接在这些结构上：

- 过账规则：「选择 → 确认 → 校验 → 提交 → 更新库存 → 记日志」。角色现为老板 / 管理 / 烘豆师 / 只读。
- 生豆：`inventory_balances` + `inventory_movements` + 单据，按 Lot + 仓位；可用 = 已放行 − 已预留；有预留、领料（`roast_issue`）、退料（`roast_return`）。
- 烘焙批次：`roast_batches` 状态 `draft → ready → roasting → awaiting_review → completed / cancelled`；`roast_batch_inputs` 记计划/领料/退料；完成时写 `actual_input_grams`、`drop_output_grams`、`loss_grams`、`output_measure_point`，并生成 `roasted_lots`。完成校验要求有投入、实际投豆、下豆重量及 Charge/Drop 事件（见 `src/domain/roast-batch.ts`）。**净消耗 = 已领料 − 已退料；实际投豆不得超过净领料。**
- 熟豆目前无分仓、无流水，包装直接改 `on_hand_grams`。这仍是门店账的最大缺口，P0 必须先补。
- 成品按袋，有 `finished_lot_movements` 与预留；尚无按仓位余额。批发出库走 `shipments`。
- 盘点表已支持多品类，页面只做成品且创建即过账、写死演示标记，门店日盘不得沿用。
- 不向机台发指令的边界已存在于产品约束中，现烘不得突破。

------------------------------------------------------------------------

## 3. 总体设计

### 3.1 场所与逻辑仓位

两个经营场所，四个逻辑仓位（现烘待交付可用同一「客户待领」口径，见下）：

| 编码建议 | `location_kind` | 场所 | 用途 | 计入可售 |
|----------|-----------------|------|------|----------|
| `WORKSHOP` | `warehouse` | 工坊 | 生豆默认仓、熟豆散豆默认仓、未调出的成品、现烘领料与下豆 | 公司资产且已放行未预留：是。客户现烘产出：否 |
| `STORE_BAR` | `bar` | 门店 | 杯售吧台散豆，只从工坊调入 | 是 |
| `STORE_FG` | `store` | 门店 | 零售整包，只从工坊成品调入 | 是 |
| `STORE_CUSTODY` | `custody` | 门店同址 | 客人寄存 | **否** |

另用 `ownership_kind`（`company` / `customer`）区分公司豆与客户现烘产出。客户名下熟豆即使暂存在工坊待交付，也**不计可售、不可调入吧台、不可作整包零售或批发**。可售口径 = 公司所有 ∧ 非 custody ∧ 已放行 ∧ 未预留。

期初：现有 `roasted_lots.on_hand_grams`、`finished_lots.on_hand_bags` 全部记入工坊仓，并写 `opening_balance` 流水。之后总账为各仓合计投影，须能用流水重算。

### 3.2 四条通道，不混单

| 通道 | 单据 | 库存结果 |
|------|------|----------|
| 批发（已有） | `orders` → 预留 → `shipments` | 扣工坊（或指定仓）成品袋 |
| 门店按杯 | `store_sales` 行 `cup` | 扣吧台公司熟豆克数 |
| 门店整包 | `store_sales` 行 `retail_bag` | 扣门店成品仓袋数 |
| 生豆现烘 | `fresh_roast_orders`（可关联一张销售单记金额） | 确认时预留工坊生豆；领料时扣生豆；完成时产出**客户**熟豆；交付出库或转入寄存柜 |

门店销售即时扣减，不走批发预留。同一成品 Lot 的可调拨 / 门店可卖袋数不得吃掉批发预留。P0 约定：**成品预留全部视为占用工坊仓**；可调拨袋数 = 工坊仓在库 − 该 Lot `reserved_bags`。

### 3.3 按杯换算（默认 18g）

```text
账面克数 = 杯数 × 本次 dose_grams
新建出品卡 default_dose_grams 默认 = store_settings.default_dose_grams（拍板值 18）
店员确认前可改按克；过账快照 drink_card、dose、cups、grams、entry_mode
修改出品卡不得回写已过账记录
大约可做杯数（仅展示）= floor(剩余克数 / 该卡当前 default_dose_grams)
```

### 3.4 寄存期限与 30 天循环提醒

| 字段 | 拍板默认 | 说明 |
|------|----------|------|
| `deposit_shelf_life_days` | **300** | 可改。到期日 = 起算日 + 该天数 |
| `deposit_shelf_life_from` | `roasted_on` | 可改为 `packed_on` / `intake_on`。无起算日时不自动到期，状态 `unscheduled` |
| `deposit_reminder_interval_days` | **30** | 从 **收存日** `intake_on` 起，每满 N 天一轮系统内提醒 |

到期计算：若手工登记了 `holding.best_before_on` 则以其为准；否则在起算日与 300 天均有值时计算。状态：`unscheduled` / `ok` / `expired`。不再使用「提前几天即将到期」作为主提醒（v2 的 lead days 被 30 天循环替代）。

循环提醒：对 `remaining_grams > 0` 的持有，第 n 轮到期日 = `intake_on + n * 30 天`（n = 1, 2, …）。工作台列出「已到提醒日且本轮尚未关闭」的持有。店员可在系统内关闭本轮（只表示已看到，不改库存、不联系客人）。下一轮到期后再出现。已过期的持有以过期标记为主，核销仍须 `expired_ack`。

不自动对外发消息。

### 3.5 生豆现烘（业务口径）

```text
客人选已放行生豆 Lot + 生豆克数（现场或预约）
  → 店员/管理确认订单（可记金额，不收款）
  → 按生豆克数预留工坊生豆（复用 reserve）
  → 系统生成烘焙批次草稿并挂接（planned_input_grams = 预留克数，标记现烘/客户）
  → 烘豆师按现有工作台：就绪、领料、开焙、录入事件、实际投豆、下豆重量、完成
  → 批次完成：loss_grams = 实际投豆 − 指定口径出豆；出豆 Lot 所有权 = 客户
  → 店员：交付给客人（实物离账）或转入寄存（custody + holding，不计可售）
```

- 不用预估失重写库存。预估出豆若在 P1 展示，须标明「仅估计」。
- 一对订单 P0 只对应一个生豆 Lot、一个烘焙批次，不把多个客人的豆合炉（合炉归属无法拆清，列入更后期）。
- 取消：未领料则可取消并释放预留；已领料须先按现有规则退料/取消批次，再关单，不得留下无主预留或无主在制。
- **机台控制：现烘流程不得增加、调用或暗示任何下发烘焙机指令的能力。**

### 3.6 过账总规则

与 v2 相同：选择 → 确认 → 校验 → 提交 → 更新余额 → 流水 + `audit_logs`。已过账不可改删，纠正走冲销。幂等键 `UNIQUE (studio_id, idempotency_key)`。可售必须排除 custody 与 `ownership_kind = 'customer'` 的全部数量。

------------------------------------------------------------------------

## 4. 数据表草案（字段级，非可执行迁移）

约定同 v2：`id text`，`owner_id`，`studio_id`，整数克/袋，`timestamptz`，流水只追加。实施时再写 migration，须另确认才执行。

### 4.1 扩展现有表

```text
locations
  + location_kind TEXT NOT NULL DEFAULT 'warehouse'
      CHECK (location_kind IN ('warehouse', 'store', 'bar', 'custody'))
  + parent_location_id TEXT NULL REFERENCES locations(id)

stocktakes
  + studio_id
  + scope_kind TEXT NOT NULL DEFAULT 'warehouse_full'
      CHECK (scope_kind IN ('store_daily', 'warehouse_full'))
  + location_id TEXT NULL REFERENCES locations(id)
  + counted_on DATE NULL
  + counted_by_member_id TEXT NULL

stocktake_lines
  + holding_id TEXT NULL REFERENCES bean_deposit_holdings(id)
  + reason_code TEXT NULL

customers
  + phone_normalized TEXT NULL   -- 仅店内查找，不外发

roasted_lots
  + roasted_on DATE NULL
  + best_before_on DATE NULL
  + ownership_kind TEXT NOT NULL DEFAULT 'company'
      CHECK (ownership_kind IN ('company', 'customer'))
  + owner_customer_id TEXT NULL REFERENCES customers(id)
      -- ownership_kind = customer 时必填
  + fresh_roast_order_id TEXT NULL REFERENCES fresh_roast_orders(id)

finished_lots
  + packed_on DATE NULL
  + best_before_on DATE NULL
  -- 成品零售仍是公司资产；客户现烘 P0 不自动包装成 finished_lot

roast_batches
  + purpose TEXT NOT NULL DEFAULT 'production'
      CHECK (purpose IN ('production', 'fresh_roast'))
  + fresh_roast_order_id TEXT NULL REFERENCES fresh_roast_orders(id)
  -- 现烘批次完成时仍走既有 actual_input / drop_output / loss_grams / measure_point
```

角色枚举扩展为 `owner | manager | roaster | staff | viewer`，邀请可选 `staff`。

### 4.2 工作室门店设置

```text
store_settings
  id                         TEXT PK
  owner_id                   TEXT/UUID NOT NULL
  studio_id                  UUID NOT NULL UNIQUE
  workshop_location_id       TEXT NOT NULL REFERENCES locations(id)
  bar_location_id            TEXT NOT NULL REFERENCES locations(id)
  store_fg_location_id       TEXT NOT NULL REFERENCES locations(id)   -- v3 必填
  custody_location_id        TEXT NOT NULL REFERENCES locations(id)
  default_dose_grams         INTEGER NOT NULL DEFAULT 18
      CHECK (default_dose_grams > 0)
  deposit_shelf_life_days    INTEGER NOT NULL DEFAULT 300
      CHECK (deposit_shelf_life_days > 0)
  deposit_shelf_life_from    TEXT NOT NULL DEFAULT 'roasted_on'
      CHECK (deposit_shelf_life_from IN ('roasted_on', 'packed_on', 'intake_on'))
  deposit_reminder_interval_days INTEGER NOT NULL DEFAULT 30
      CHECK (deposit_reminder_interval_days > 0)
  created_at, updated_at
```

以上默认值是用户拍板数字，不是方案自行估的行业值。界面允许之后修改，不在业务代码里写死到无法配置。

### 4.3 熟豆 / 成品分仓与流水

`roasted_lot_balances`、`roasted_lot_movements` 同 v2，并增补：

```text
roasted_lot_movements.movement_type 增加：
  fresh_roast_output     -- 现烘完成，客户熟豆入账（通常入工坊待交付）
  fresh_roast_deliver    -- 交付给客人，出库离账
  -- 以及既有：opening_balance, transfer_out/in, pack_issue,
  -- blend_in/out, store_cup_sale, deposit_intake_in,
  -- deposit_redeem_out, deposit_return_out, stocktake_adjust, reversal

reference_type 可含：fresh_roast_order
```

成品（P0 必做）：

```text
finished_lot_balances
  id                  TEXT PK
  owner_id, studio_id
  finished_lot_id     TEXT NOT NULL REFERENCES finished_lots(id)
  location_id         TEXT NOT NULL REFERENCES locations(id)
  on_hand_bags        INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_bags >= 0)
  updated_at          TIMESTAMPTZ NOT NULL
  UNIQUE (studio_id, finished_lot_id, location_id)

finished_lot_movements 增补：
  + location_id TEXT NULL REFERENCES locations(id)
      -- 历史批发流水可空；门店调拨/零售/收存必须填
  movement_type 增补：opening_balance, transfer_out, transfer_in,
                   store_sale, deposit_intake_out
```

不变式：`finished_lots.on_hand_bags` = 各仓合计 = 流水重算。custody 与客户所有熟豆不计可售。

### 4.4 调拨单

熟豆调拨表同 v2，P0 方向仅 **工坊 → 吧台**，且只调 `ownership_kind = company` 的已放行 Lot。

成品调拨（P0 必做，与熟豆分表，避免袋/克混列）：

```text
finished_transfers
  id                     TEXT PK
  owner_id, studio_id
  code                   TEXT NOT NULL
  status                 TEXT NOT NULL CHECK (status IN ('draft', 'posted', 'reversed'))
  from_location_id       TEXT NOT NULL REFERENCES locations(id)  -- 工坊
  to_location_id         TEXT NOT NULL REFERENCES locations(id)  -- 门店成品仓
  idempotency_key        TEXT NOT NULL
  notes                  TEXT NULL
  created_by_member_id   TEXT NOT NULL
  posted_at, posted_by_member_id
  reversed_by_transfer_id TEXT NULL REFERENCES finished_transfers(id)
  created_at, updated_at
  UNIQUE (studio_id, code)
  UNIQUE (studio_id, idempotency_key)
  CHECK (from_location_id <> to_location_id)

finished_transfer_lines
  id, transfer_id, line_no
  finished_lot_id        TEXT NOT NULL REFERENCES finished_lots(id)
  quantity_bags          INTEGER NOT NULL CHECK (quantity_bags > 0)
  UNIQUE (transfer_id, line_no)
```

应用层拒绝其他方向。冲销条件：门店仓仍有足够未售袋数。

### 4.5 出品卡与门店销售

```text
drink_cards
  -- 同 v2，另约定：INSERT 时 default_dose_grams 默认取 store_settings 的 18
  default_dose_grams  INTEGER NOT NULL CHECK (default_dose_grams > 0)

store_sales
  -- 同 v2；整包销售的 location_id 必须是门店成品仓
  -- channel / source 不变

store_sale_lines
  line_kind  CHECK (line_kind IN ('retail_bag', 'cup', 'fresh_roast'))
  -- retail_bag / cup 约束同 v2
  -- fresh_roast 行：不直接扣熟豆或成品；fresh_roast_order_id 必填；
  --   quantity_grams = 售出的生豆克数；green_bean_lot_id 必填
  + green_bean_lot_id TEXT NULL REFERENCES green_bean_lots(id)
  + fresh_roast_order_id TEXT NULL REFERENCES fresh_roast_orders(id)
```

一张现烘订单在确认时可同时生成（或关联）一张已过账/待过账 `store_sales`，仅用于记录销售金额与手工/CSV 以外的门店营业，**生豆预留以现烘订单为准，不在销售行上二次预留**。

### 4.6 CSV 导入

同 v2：P0 仅 `source = 'csv_import'`，列 `sold_on, external_order_no, item_name, quantity, unit, amount_minor, channel, notes`，`unit` 为 `cup` 或 `bag`。**现烘订单 P0 不走 CSV**，只手工开单。未映射不扣库存；确认后才过账。

### 4.7 寄存与提醒日志

`bean_deposit_accounts` / `holdings` / `transactions` 同 v2（无客人确认字段、无秤外键）。收存来源增加现烘：`source_fresh_roast_order_id`。

```text
bean_deposit_holdings
  + source_fresh_roast_order_id TEXT NULL REFERENCES fresh_roast_orders(id)
  -- 整包收存与现烘收存二选一来源；校验不可重复收存

bean_deposit_reminder_logs
  id                  TEXT PK
  owner_id, studio_id
  holding_id          TEXT NOT NULL REFERENCES bean_deposit_holdings(id)
  cycle_no            INTEGER NOT NULL CHECK (cycle_no > 0)
  due_on              DATE NOT NULL
  surfaced_at         TIMESTAMPTZ NULL
  dismissed_at        TIMESTAMPTZ NULL
  dismissed_by_member_id TEXT NULL
  UNIQUE (holding_id, cycle_no)
```

关闭本轮只写本表，不改 `remaining_grams`。

### 4.8 生豆现烘订单

```text
fresh_roast_orders
  id                     TEXT PK
  owner_id, studio_id
  code                   TEXT NOT NULL
  status                 TEXT NOT NULL
      CHECK (status IN (
        'draft', 'confirmed', 'scheduled', 'in_roast',
        'completed', 'delivered', 'deposited', 'cancelled'
      ))
  timing                 TEXT NOT NULL CHECK (timing IN ('now', 'appointment'))
  scheduled_at           TIMESTAMPTZ NULL
      -- timing = appointment 时必填
  customer_id            TEXT NOT NULL REFERENCES customers(id)
  green_bean_lot_id      TEXT NOT NULL REFERENCES green_bean_lots(id)
  green_location_id      TEXT NOT NULL REFERENCES locations(id)  -- P0：工坊生豆仓
  planned_green_grams    INTEGER NOT NULL CHECK (planned_green_grams > 0)
  reservation_document_id TEXT NULL REFERENCES inventory_documents(id)
  roast_batch_id         TEXT NULL REFERENCES roast_batches(id)
  actual_input_grams     INTEGER NULL
  output_grams           INTEGER NULL
  output_measure_point   TEXT NULL
  loss_grams             INTEGER NULL
  loss_bps               INTEGER NULL
      -- 失重基点 = round(loss_grams * 10000 / actual_input_grams)；仅完成时写入
  roasted_lot_id         TEXT NULL REFERENCES roasted_lots(id)
  store_sale_id          TEXT NULL REFERENCES store_sales(id)
  fulfillment            TEXT NULL
      CHECK (fulfillment IS NULL OR fulfillment IN ('pending', 'delivered', 'deposited'))
  deposit_account_id     TEXT NULL REFERENCES bean_deposit_accounts(id)
  idempotency_key        TEXT NOT NULL
  payment_note           TEXT NULL
  amount_minor           INTEGER NULL
  currency_code          TEXT NOT NULL DEFAULT 'CNY'
  notes                  TEXT NULL
  created_by_member_id   TEXT NOT NULL
  confirmed_at, confirmed_by_member_id
  completed_at
  fulfilled_at, fulfilled_by_member_id
  cancel_reason          TEXT NULL
  cancelled_at
  created_at, updated_at
  UNIQUE (studio_id, code)
  UNIQUE (studio_id, idempotency_key)
  UNIQUE (roast_batch_id)          -- P0 一批次只服务一单
```

与 `roast_batches.fresh_roast_order_id`、`roasted_lots.fresh_roast_order_id` 形成互指时，迁移中先建表再后置外键，或以本表为权威链接、另一侧只存可空 ID 不做双向强约束。实施时选一种，避免循环插入失败。

状态允许迁移：

```text
draft → confirmed | cancelled
confirmed → scheduled | in_roast | cancelled     -- 无预约日期的现场单可跳过 scheduled
scheduled → in_roast | cancelled
in_roast → completed | cancelled                 -- 取消须先处理领料/退料
completed → delivered | deposited
delivered / deposited / cancelled 为终态
```

### 4.9 不在 P0 / P1 建立的表

`scale_devices`、`scale_readings`、品牌点单凭证表：不建。

------------------------------------------------------------------------

## 5. 关键流水规则

全部单事务；失败不得声称已过账。

### 5.1 工坊 → 吧台（熟豆）与工坊 → 门店成品（整包）

熟豆调拨同 v2：仅公司已放行 Lot；源仓足够；两边流水 `transfer_out` / `transfer_in`；合计不变；店员不可过账；冲销须吧台余量仍够。

成品调拨：

1. 权限：老板/管理。
2. 校验：源是工坊、目标是门店成品仓；Lot 已放行；`quantity_bags ≤ 工坊仓在库 − reserved_bags`；幂等。
3. 每行：锁余额；工坊袋数减少，写 `transfer_out`；门店袋数增加，写 `transfer_in`；`on_hand_bags` 合计不变；预留袋数不变且仍挂在工坊口径下。
4. 单据 `posted`，审计 `finished_transfer.post`。
5. 冲销：门店未售袋足够时反向调回工坊。已在门店售出的袋不能冲回。

### 5.2 门店销售过账

**按杯：** 扣吧台公司已放行熟豆，写 `store_cup_sale`。换算与快照同 v2，默认 dose 18，可改。

**整包：** 扣**门店成品仓**已放行未预留袋（门店仓本身 P0 不应持有预留），写 `store_sale`。不得扣工坊仓、不得扣客户豆、不得扣吧台克数。

冲销：退回原仓。已转寄存的销售行须先冲销收存。

### 5.3 每日盘点

`store_daily` 覆盖：吧台公司熟豆（按 Lot）、门店成品（按 Lot）、寄存柜（按 holding）。现烘已完成但尚未交付/转存的客户豆在工坊待交付，**不进入门店日盘**；由工坊盘点或现烘待交付列表另行核对（P0 在现烘单列表上显示待交付克数即可）。

其余同 v2：账面来自已过账流水；有差异必填原因；提交时账面变化则拒绝并刷新；店员录入、管理过账；寄存差异不得用可售填平。原因编码同 v2（无拆包损耗）。不得创建即过账、不得写死 `isDemo: true`。

### 5.4 寄存收存、核销、提醒

收存来源：已过账整包销售行，或已完成且尚未履行的现烘单。一行/一单只可收存一次。

- 整包收存：销售已扣门店成品；收存把对应克数（`bags × 当时 sku.net_weight_grams` 快照）记入 holding，实物转入 custody，不计可售。
- 现烘转寄存：见 5.5，不经过公司可售。

核销同 v2：默认按杯（默认 18g 或该卡克数），可改按克；店员确认；过期须 `expired_ack`；扣 holding 与 custody，**不扣吧台**。

30 天提醒：工作台按 4.7 计算到期轮次；关闭本轮只写日志。300 天过期标记独立计算。

### 5.5 生豆现烘流水（复用现有生豆与批次，不控机）

**确认订单（draft → confirmed，现场单可同时视为可排产）：**

1. 生豆 Lot 必须已放行；工坊仓可用克数 ≥ `planned_green_grams`。
2. 调用现有生豆预留（`reserve` / `r82_reserve_green` 同类语义）：预留 `planned_green_grams`，记下 `reservation_document_id`。
3. 创建 `roast_batches`：`purpose = 'fresh_roast'`，`status = 'draft'`，`planned_input_grams = planned_green_grams`，挂 `fresh_roast_order_id`；投入行指向该生豆 Lot 与工坊仓。
4. 可选生成关联 `store_sales`（行 `fresh_roast`）只记金额，不再预留一次。
5. 预约单 `scheduled_at` 必填，状态可为 `scheduled`；现场单 `timing = now`。
6. 审计 `fresh_roast.confirm`。

**开焙 / 领料：** 烘豆师在现有烘焙工作台操作。领料走现有 `roast_issue`（预留转领料、扣生豆在库）。订单转为 `in_roast`（可由批次进入 `roasting` 时同步）。**系统不向机台下发开始/火力/下豆等指令。**

**退料、取消：** 走现有 `roast_return` 与批次 `cancelled` 规则（退料后净领料不得低于已录实际投豆）。订单取消时：若仅预留则释放预留；若已领料必须先退清或随批次取消处理完毕。不得只关销售单而留下预留。

**完成批次：** 走现有 `finishRoastBatch`：校验实际投豆、出豆、测量口径、必要事件；`loss_grams = actual_input_grams - drop_output_grams`（按所填 `output_measure_point` 标记口径，不得把不同口径叫成同一失重）。回写订单的实际投豆、出豆、`loss_bps`、完成时间。

产出 `roasted_lots`：

- `ownership_kind = 'customer'`，`owner_customer_id` 为下单客人；
- `on_hand_grams = output_grams`，余额记在工坊仓（待交付），写 `fresh_roast_output` / `in`；
- **不进入公司可售，不可调吧台、不可零售、不可批发预留**；
- 不强制再走公司质量放行；杯测可选，不阻断交付。
- 订单状态 `completed`，`fulfillment = pending`。

若出豆为 0：不建可交付持有，按异常完成/取消处理生豆净消耗，须填原因，不得把已消耗生豆悄悄转回可售而不记流水。

**交付：** 权限店员/管理/老板。校验订单 `completed` 且待履行。客户熟豆从工坊待交付出库，写 `fresh_roast_deliver` / `out`，余额到 0；`fulfillment = delivered`。豆已离开本店账。

**转寄存：** 同样权限与前置。客户熟豆从工坊待交付转入 `STORE_CUSTODY`（`transfer` 或 `deposit_intake_in`，所有权仍是客户）；创建/使用该客人寄存账户与 holding（`remaining_grams = 出豆克数`，`roasted_on` 取批次完成日，`best_before_on` 按 300 天规则计算，`source_fresh_roast_order_id` 填写）；`fulfillment = deposited`。此后核销走寄存规则。不得把该豆改成公司可售。

**冲销交付或误转寄存：** 仅当实物仍可退回待交付状态时由管理/老板处理，写反向流水。

现烘与公司生产批次共用工作台，但列表须能筛选 `purpose = fresh_roast`，并显示客人、计划克数、预约时间。店员不进入配方或曲线深度页。

------------------------------------------------------------------------

## 6. 角色权限矩阵

烘焙配方明细对店员、只读不可见。出品卡店员只读已启用项。现烘领料与完批是烘焙写操作，归烘豆师（及老板/管理），店员只开单、查看进度、交付或转寄存。

| 动作 | 老板 | 管理 | 烘豆师 | 店员 | 只读 |
|------|------|------|--------|------|------|
| 看门店工作台、日报、寄存、销售/调拨/现烘进度 | 是 | 是 | 是 | 是 | 是 |
| 手工按杯/整包销售过账 | 是 | 是 | 否 | 是 | 否 |
| 开现烘单、确认、交付、转寄存 | 是 | 是 | 否（可看单） | 是 | 否 |
| 现烘批次领料、开焙记录、完成并录入出入豆 | 是 | 是 | 是 | **否** | 否 |
| 寄存开户、收存、核销 | 是 | 是 | 否 | 是 | 否 |
| 关闭 30 天提醒本轮 | 是 | 是 | 否 | 是 | 否 |
| 日盘录入 / 提交待审 | 是 | 是 | 否 | 是 | 否 |
| 日盘差异过账、各类冲销 | 是 | 是 | 否 | 否 | 否 |
| 工坊→吧台、工坊→门店成品调拨 | 是 | 是 | 否 | 否 | 否 |
| CSV 与映射、出品卡与门店设置 | 是 | 是 | 否 | 否 | 否 |
| 烘焙配方明细 | 是 | 是 | 是 | **否** | 否 |
| 向机台发控制指令 | 否（本方案不提供此能力） | 否 | 否 | 否 | 否 |
| 生豆入库、公司生产批次、包装、批发发货 | 维持现状 | 同左 | 同现有 `canWriteBusiness` | **否** | 否 |
| 邀请/改成员 | 是 | 是 | 否 | 否 | 否 |

店员不得并入 `canWriteBusiness`。谓词建议：`canWriteStorefront`（老板/管理/店员）、`canPostStoreAdjustments`（老板/管理）、`canManageStoreSettings`（老板/管理）。现烘完批沿用烘焙写权限，但须校验操作者不是店员。

------------------------------------------------------------------------

## 7. 关键页面与手机流程

规范同前：390 单列，底部主操作，44px 按钮；先摘要再确认。经营下设「门店」分组。

### 7.1 页面清单（P0）

在 v2 清单上增加并启用整包调拨：

| 路由建议 | 用途 | 店员 |
|----------|------|------|
| `/store` | 工作台：今日杯/整包/现烘、30 天提醒与过期寄存、待交付现烘、今日日盘 | 是 |
| `/store/sales/new` | 按杯或整包手工销售 | 是 |
| `/store/sales`、`/store/sales/[id]` | 列表详情；冲销仅管理/老板 | 是 |
| `/store/transfers/new` | 调拨：选「散豆到吧台」或「整包到门店」 | 否 |
| `/store/stocktakes/new` 与详情 | 日盘（含门店成品） | 录入是，过账否 |
| `/store/deposits/*` | 账户、收存、核销、提醒关闭 | 是 |
| `/store/fresh-roasts/new` | 现烘开单（现场/预约） | 是 |
| `/store/fresh-roasts`、`/[id]` | 进度、待交付、交付/转寄存 | 是（不进入完批） |
| `/store/imports` | CSV | 否 |
| `/store/settings` | 仓位、300/30/18 等可配置项、出品卡 | 否 |
| 现有 `/production/batches` | 烘豆师筛「现烘」，沿用完成流程，无新增控机入口 | 店员不进配方/深度曲线 |

### 7.2 手机：按杯 / 整包销售

按杯同 v2，默认克数 18（或该卡值）。整包：选 SKU 与门店成品 Lot、袋数，确认扣门店仓。可用不足则不可提交。

### 7.3 手机：日盘与核销

同 v2，日盘增加门店成品行。核销默认 18g/杯或该卡克数。工作台另有「30 天提醒」列表，可关闭本轮。

### 7.4 手机：现烘开单与交付

1. 选客人（可新建）→ 选已放行生豆 Lot（出示工坊可用克数）→ 输入生豆克数。
2. 选「现在烘」或「预约」并填时间。可选金额备注。
3. 确认页写明：将预留生豆 Xg，完成后按实际出豆交给客人，失重以完成后的记录为准。底部「确认下单」。
4. 提交后展示单号与状态。预约显示时间。店员不能点「开始烘焙」去控机，只能看到「待烘焙 / 烘焙中 / 待交付」。
5. 烘豆师在烘焙工作台打开该批次，按现有步骤领料、记录、完成（手填投豆与出豆）。
6. 完成后店员打开订单，看到实际出豆与失重（克和百分比），底部二选一：「确认交付」或「转入寄存」。转寄存须选定/开立账户，确认后按 300 天计算到期日。

### 7.5 调拨

管理在同一入口选类型：熟豆到吧台，或整包到门店成品仓。确认页写明方向与数量。店员只在销售页看到调入后的可用量。

------------------------------------------------------------------------

## 8. P0 验收标准

获准开发并实现后验收，本文不是开工或迁移授权。

**分仓与调拨**

- 熟豆、成品各仓合计 = 总账 = 流水重算；包装扣减有熟豆流水。
- 只能工坊→吧台（公司已放行散豆）、工坊→门店成品（袋数 ≤ 工坊在库 − 预留）。店员调拨失败且无半边账。
- 幂等键重复提交不二次扣减。冲销不得收回已售数量。

**销售与 CSV**

- 按杯扣吧台；默认 18g 可改；改出品卡不影响历史快照。
- 整包只扣门店成品仓。
- CSV 未映射、重复外部单号不过账。现烘不走 CSV。

**日盘与寄存**

- 日盘含吧台、门店成品、寄存柜；账面不含草稿；差异须原因；账面变化须刷新；无创建即过账、无写死演示。
- 整包或现烘收存后不计可售。核销不扣吧台。
- 到期日 = 烘焙日 + 300 天（可配置起算）；过期须勾选才能核销。
- 收存满 30/60/90… 天出现系统内提醒，关闭本轮后到下一轮再出现；无外部消息。

**生豆现烘**

- 确认后生豆可用减少（预留），未领料取消则释放。
- 完成批次后：生豆按实际投豆净消耗（领料 − 退料，且实际投豆 ≤ 净领料）；`loss_grams` 与口径一致；出豆 Lot 为客户所有，可售列表、吧台调拨、整包零售均不可见。
- 交付后客户 Lot 在库为 0；转寄存后出现在该客人 holding，可售仍为 0。
- 全程无任何机台控制调用（测试与代码审查均不可出现下发指令入口）。
- 店员不能完批/领料；烘豆师不能把门店销售过账（与矩阵一致）。

**角色与体验**

- 店员不能看烘焙配方 API/页面；390 主流程单列、主按钮 ≥ 44px。
- 不处理付款。
- 自动化覆盖：两类调拨守恒、杯售与整包扣对仓、现烘预留/完成/交付/寄存口径、失重计算、300 天到期与 30 天提醒、过期须确认、幂等、店员权限拒绝。

------------------------------------------------------------------------

## 9. 风险

1. 熟豆无流水仍是最大结构风险；包装路径必须先改造。
2. 成品预留目前是 Lot 级而非仓位级。P0 用「预留全占工坊」避免超调；若以后要在门店预留须再拆余额，本轮不做。
3. 客户现烘豆若未打 `ownership_kind = customer` 或误入公司仓，会被卖掉。验收必须卡住。
4. 现烘与公司生产共用批次表，完成逻辑要分支所有权，但不能改坏公司生产完批。
5. 失重口径必须带测量时点，避免和下豆即刻/冷却后混比。
6. r8.2 迁移仍未获准；本方案不是执行授权。
7. CSV 重复映射、盘点并发、袋/克/杯混用：同 v2 防护。
8. 30 天提醒若做成对外通知会违反既定规则；只允许工作台内关闭本轮。
9. 店员若并入 `canWriteBusiness` 会获得领料与工坊写权限。
10. 须由用户指定单一代码基线后再开工，避免在未整合的 UI/AI 分支上各做一份。

------------------------------------------------------------------------

## 10. 建议开工顺序（获准开发之后）

1. 角色、权限谓词、导航（配方对店员不可见）。
2. 仓位、`store_settings`（300 / 30 / 18）、熟豆与成品分仓流水、期初、改造包装/拼配。
3. 两类调拨。
4. 出品卡与按杯、整包销售。
5. 门店日盘。
6. 寄存、300 天到期、30 天循环提醒、整包收存与核销。
7. 现烘订单、生豆预留/释放、批次挂接、完成时客户所有权、交付与转寄存（不控机）。
8. CSV（杯与整包）与适配层留位。

仍只在获准的本地分支进行；push、PR、部署、迁移另候确认。

------------------------------------------------------------------------

## 11. 称量与点单 API（非本版本排期）

与 v2 相同：不接秤、不接点单 API。将来另开方案。

------------------------------------------------------------------------

## 12. 仍需用户决定的问题

业务规则已可按本 v3 实施，不再把天数、整包、默认克数、现烘是否要做列为问题。

现烘口径已写明为「按生豆克数售卖，客人得实际出豆，失重如实记录」。若日后要改成承诺熟豆克数再结算，再单独变更即可。

实施前只需一次过程确认（不算未决业务）：以哪条代码基线开工，以及是否授权在本地开始写代码（仍不 push、不部署、不执行迁移）。

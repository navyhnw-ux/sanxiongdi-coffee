# 三兄弟咖啡烘焙管理平台 · 门店运营功能方案 v2

- 文档：`store-ops-plan-v2-20261118.md`
- 基于：`/workspace/threebro/reviews/store-ops-plan-20261118.md`（v1，保留不改）
- 日期：2026-11-18（Asia/Shanghai）
- 状态：已按用户拍板细化，可作为 P0 开工规格。本文只出方案，不改代码、不 push、不合并、不部署、不对线上库执行迁移。
- 代码依据与 v1 相同：本地副本 `/workspace/threebro/promo/app`（`dbfb768`，含 r8.2 库存文件）；对照 `/workspace/threebro/deliveries/ui-v2-p0/`（`00e6aed`，不改库存核心）与 `/workspace/threebro/deliveries/ai-v12/`（`2dceacf`，无门店/寄存表）。UI v2 与 AI v1.2 尚未整合。本功能接在现有库存与经营核心上。
- 既有约束仍然有效：GitHub 更新、PR、合并、部署、迁移须用户逐次明确确认。两个仍未获准执行的迁移继续不执行：`20261116_r82_accept_studio_invite.sql`、`20261116_r82_inventory_rpc.sql`。获准开发后，本方案中的新表也须另写成 migration，再单独确认后才能执行。

------------------------------------------------------------------------

## 0. 已拍板结论（2026-11-18）

| 问题 | 结论 | 对方案的约束 |
|------|------|----------------|
| 点单 / 收银系统 | 暂时没有，手工记 | P0 只做手工录入与 CSV 导入。接口适配层只留空位与统一事件形状，不实现任何品牌 API。 |
| 称量设备 | 不接秤 | P0、P1 均不包含称量设备、采集页、读数表。称量仅作为更后期可选，见第 12 节。 |
| 寄存怎么扣 | 默认按杯，可改按克 | 核销与按杯销售都以出品卡克数为换算源。确认页默认为杯，可切换为手输克数。账本只记整数克。 |
| 寄存期限 | 有期限；过期提醒，但仍可冲 | 期限天数与提醒提前天数是可配置项，**待填，本方案不代定具体天数**。到期在系统内提醒，不对外发消息。过期后仍允许核销，店员须勾选「已过期仍核销」再过账。 |
| 杯售豆从哪来 | 工坊散豆调到吧台 | P0 只做工坊仓 → 门店吧台的熟豆调拨。不做「拆零售袋上吧台」。 |
| 店员角色 | 要加 | 新增角色 `staff` / 店员。烘焙配方对店员不可见。权限矩阵见第 6 节。 |
| 寄存核销确认 | 店员确认并留记录 | 不需要客人当面确认。流水必记店员、时间、账户、持有、杯/克、出品卡快照。 |
| 规模 | 工坊 + 一个门店 | 两个经营场所，暂不做多店、不跨店共用另一套账户模型。逻辑仓位仍须拆开，见 3.1（寄存柜与吧台不可混为一账）。 |

v1 中与上述冲突的内容（点单 API 作为 P1、称量作为 P1、拆包作为 P0 路径、客人确认作为拍板项、多店）在本文作废，以本文为准。

------------------------------------------------------------------------

## 1. 范围与非目标

P0 要交付的能力：

1. 熟豆按仓位记账，并补齐熟豆流水（门店账的前置）。
2. 工坊散豆调拨到门店吧台。
3. 门店销售出库：按杯消耗吧台散豆，以及零售整包（若门店卖整包，见第 13 节剩余问题）。
4. 每日盘点：理论 vs 实盘、损耗原因、手机机边草稿，确认后才过账。
5. 手工录入与 CSV 导入；导入只生成待确认草稿。
6. 客人寄存：从已过账销售收存、默认按杯核销（可改按克）、剩余与到期提醒、客户资产不计可售。
7. 店员角色与权限。

非目标（本方案不纳入 P0 / P1）：

- 不接收或不处理付款、退款、分账；金额字段只记录，不表示已收款。
- 不自动向客人发送短信、微信、邮件或其他外部消息。
- 不把批发 `orders` / `shipments` 改成按杯点单。
- 不对接任何点单收银 API；不连接任何秤。
- 不拆零售袋补吧台；不开放多门店。
- 不在本轮执行任何迁移或改代码。

------------------------------------------------------------------------

## 2. 现状摘要（与 v1 一致，只写已查到的事实）

现有系统偏工坊与批发，过账规则是「选择 → 确认 → 校验 → 提交 → 更新库存 → 记日志」。角色现为 `owner` / `manager` / `roaster` / `viewer`（老板 / 管理 / 烘豆师 / 只读）。

- `locations`：有编码、名称、默认仓，无类型，目前主要用于生豆。
- 生豆：`inventory_balances` + `inventory_movements` + 单据，按 Lot + 仓位，流水只追加。
- 熟豆：`roasted_lots` 只有 Lot 级 `on_hand_grams` 与 `quality_status`，无分仓、无流水。包装/拼配直接改 `on_hand_grams`。
- 成品：按袋；`finished_lot_movements` 已有。SQLite 有质量分层；Postgres 分层列写在未执行的 r8.2 迁移里，存在漂移。
- 批发：`customers`、`orders`、`shipments`、预留、退货，按袋。`customers` 无独立电话字段。
- 盘点：`stocktakes` / `stocktake_lines` 已支持成品、熟豆、生豆及行上仓位，差异 = 实盘 − 账面，有差异须填原因，过账写调整流水。服务与页面目前只做成品袋，创建后立即过账，且写死 `isDemo: true`。
- 未见出品卡、门店销售单、点单导入、寄存表；未见烘焙日 / 赏味截止日字段。
- r8.2 库存 RPC 已写在仓库、未对线上 apply，且不含盘点、门店销售、寄存。

因此：不能直接在 `roasted_lots.on_hand_grams` 上扣杯售，否则会与包装扣减互相覆盖，日盘无法追溯。P0 必须先补熟豆分仓与流水，并把现有包装/拼配扣减改为走同一套流水。

------------------------------------------------------------------------

## 3. 总体设计

### 3.1 场所与逻辑仓位

经营规模：一个工坊 + 一个门店。不是「全系统只能有两行 `locations`」。吧台可售豆与客人寄存豆必须分开，否则会把客户资产盘进可售。

P0 逻辑仓位：

| 编码建议 | `location_kind` | 场所 | 用途 | 计入可售 |
|----------|-----------------|------|------|----------|
| `WORKSHOP` | `warehouse` | 工坊 | 熟豆散豆默认所在仓；成品若尚未调出也在此 | 是（已放行且未预留） |
| `STORE_BAR` | `bar` | 门店 | 杯售用的吧台散豆，只从工坊调入 | 是 |
| `STORE_FG` | `store` | 门店 | 零售整包。仅当门店卖整包时启用 | 是 |
| `STORE_CUSTODY` | `custody` | 门店（同址） | 客人寄存实物，逻辑隔离 | **否** |

P0 不建第二个门店，不设跨店调拨。`store_settings` 固定指向上述仓位，不做门店主数据列表。

存量熟豆的期初：把现有 `roasted_lots.on_hand_grams` 全部记入工坊仓，并写一笔期初流水（`movement_type = 'opening_balance'`），之后 `on_hand_grams` 只作为各仓位合计投影，须能用流水重算。

### 3.2 两条库存通道，不混用

| 通道 | 单据 | 过账结果 |
|------|------|----------|
| 批发（已有） | `orders` → 预留 → `shipments` | 扣成品袋，`finished_lot_movements.movement_type = 'shipment'` |
| 门店（新增） | `store_sales` | 按杯扣吧台熟豆克数，或零售整包扣门店成品袋 |

门店销售默认即时扣减，不走批发预留。同一成品 Lot 若既批发又零售，可用量仍是「已放行 − 已预留」；门店不得扣到已预留部分。

### 3.3 按杯克数换算

出品卡（表名 `drink_cards`，避免与烘焙 `recipes` 混淆）是唯一换算源。系统不填写「行业平均克数」。

```text
账面克数 = 杯数 × 该次使用的 dose_grams
dose_grams 默认取出品卡 default_dose_grams，店员可在确认前改克数（即切换为按克）
所有过账克数必须是正整数；杯数必须是正整数
过账时把 drink_card_id、card_name、dose_grams、cups、grams、entry_mode 快照进流水
之后修改出品卡，不得回写已过账记录
```

- `entry_mode = 'cup'`：输入杯数，克数 = 杯数 × 当时 dose（默认卡上克数，若本次改了 dose 则以本次为准并记原因）。
- `entry_mode = 'grams'`：手输克数；杯数可空。用于「按克核销 / 按克出杯」。
- 显示剩余时：剩余克数始终显示；「大约可做多少杯」= `floor(剩余克数 / 当前出品卡 default_dose_grams)`，仅作展示，不作为账本。

杯售出库时，店员选择吧台上的已放行熟豆 Lot（界面按烘焙日从旧到新建议，仍须人选定）。寄存核销默认从该账户到期日最早（无到期日则烘焙日最早，再无则收存日最早）的持有扣减，允许店员改选持有。

### 3.4 寄存期限配置（待填，不代定天数）

写在 `store_settings`：

| 字段 | 含义 | 默认值 |
|------|------|--------|
| `deposit_shelf_life_days` | 从起算日起多少天后视为过期 | **待填（空）** |
| `deposit_reminder_lead_days` | 到期前多少天在工作台标「即将到期」 | **待填（空）** |
| `deposit_shelf_life_from` | 起算日 | 建议默认 `roasted_on`（烘焙日），实施时可改；不是天数 |

计算：

```text
若 holding.best_before_on 已手工登记，以该日期为准
否则若配置天数已填且起算日有值：
    best_before_on = 起算日 + deposit_shelf_life_days
否则：期限状态 = unscheduled（未登记），不提醒、不拦截
```

状态：`unscheduled` / `ok` / `due_soon`（已填提醒天数且今天进入提醒窗口）/ `expired`（今天晚于到期日）。

过期：工作台与核销页显著标记；核销仍允许，但确认页必须勾选 `expired_ack`（已过期仍核销），并写入流水。不自动联系客人。配置未填时，不自动算到期，仍允许收存与核销。

### 3.5 过账总规则

所有会改库存或寄存剩余的操作：

1. 选择对象与数量（及仓位、出品卡等）
2. 操作者确认（店员或管理，按权限）
3. 校验：角色、状态、质量、可用量、整数、幂等键、过期勾选（如需）
4. 提交（同一事务）
5. 更新余额投影（及持有剩余）
6. 追加流水 + `audit_logs`

已过账单据不可删除、不可改数量。纠正用冲销单据（反向流水，新幂等键，引用原单）。草稿可弃单。重复提交靠 `UNIQUE (studio_id, idempotency_key)` 返回原结果。

可售汇总必须排除 `location_kind = 'custody'` 以及所有 `bean_deposit_holdings`。批发预留、零售可卖数、吧台可售、成品对账的可售口径皆如此。

------------------------------------------------------------------------

## 4. 数据表草案（字段级，非可执行迁移）

约定与现有一致：`id text` 主键（应用层 UUID 字符串），`owner_id uuid/text`，`studio_id uuid`，数量为整数，时间 `timestamptz`，金额 `*_minor` 整数分、币种默认 `CNY`。流水表只追加，禁止 UPDATE/DELETE。本节约稿供评审；实施时再写 migration，须另确认才可执行。

### 4.1 扩展现有表

```text
locations
  -- 已有：id, owner_id, code, name, is_default, created_at,（PG）studio_id
  + location_kind TEXT NOT NULL DEFAULT 'warehouse'
      CHECK (location_kind IN ('warehouse', 'store', 'bar', 'custody'))
  + parent_location_id TEXT NULL REFERENCES locations(id)
      -- P0 可空；门店吧台/成品/寄存可不建父子树

stocktakes
  -- 已有：id, owner_id, code, status, notes, is_demo, posted_at, created_at, updated_at
  + studio_id             -- 若本地 SQLite 尚未有，与其他表一并对齐
  + scope_kind TEXT NOT NULL DEFAULT 'warehouse_full'
      CHECK (scope_kind IN ('store_daily', 'warehouse_full'))
  + location_id TEXT NULL REFERENCES locations(id)
  + counted_on DATE NULL
  + counted_by_member_id TEXT NULL
  -- 行表 stocktake_lines 已有 item_kind / 三类 lot / location_id /
  -- system_qty, counted_qty, variance, reason
  -- P0 增补：
stocktake_lines
  + holding_id TEXT NULL REFERENCES bean_deposit_holdings(id)
      -- 仅寄存柜盘点行使用
  + reason_code TEXT NULL
      -- 有差异必填；取值见 5.3

customers
  + phone_normalized TEXT NULL
      -- 仅店内查找寄存，可空，不用于外发

roasted_lots
  + roasted_on DATE NULL
      -- 可从关联焙烘批次补登记，未填保持空，不编造
  + best_before_on DATE NULL   -- 可选手工覆盖

finished_lots
  + packed_on DATE NULL
  + best_before_on DATE NULL
```

`studio_members.role` / 应用枚举由

`owner | manager | roaster | viewer`

扩展为

`owner | manager | roaster | staff | viewer`

邀请可选角色加入 `staff`。数据库约束与 RLS 须同步（实施时写迁移，仍须确认后执行）。

### 4.2 工作室门店设置

```text
store_settings
  id                      TEXT PK
  owner_id                TEXT/UUID NOT NULL
  studio_id               UUID NOT NULL UNIQUE
  workshop_location_id    TEXT NOT NULL REFERENCES locations(id)
  bar_location_id         TEXT NOT NULL REFERENCES locations(id)
  store_fg_location_id    TEXT NULL REFERENCES locations(id)   -- 门店不卖整包则可空
  custody_location_id     TEXT NOT NULL REFERENCES locations(id)
  deposit_shelf_life_days     INTEGER NULL CHECK (deposit_shelf_life_days IS NULL OR deposit_shelf_life_days > 0)
  deposit_reminder_lead_days  INTEGER NULL CHECK (deposit_reminder_lead_days IS NULL OR deposit_reminder_lead_days >= 0)
  deposit_shelf_life_from     TEXT NOT NULL DEFAULT 'roasted_on'
      CHECK (deposit_shelf_life_from IN ('roasted_on', 'packed_on', 'intake_on'))
  created_at, updated_at
```

天数两字段刻意允许 NULL，表示待填。不得在迁移或种子数据里写入具体天数。

### 4.3 熟豆分仓与流水（核心补齐）

```text
roasted_lot_balances
  id                  TEXT PK
  owner_id            TEXT/UUID NOT NULL
  studio_id           UUID NOT NULL
  roasted_lot_id      TEXT NOT NULL REFERENCES roasted_lots(id)
  location_id         TEXT NOT NULL REFERENCES locations(id)
  on_hand_grams       INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_grams >= 0)
  updated_at          TIMESTAMPTZ NOT NULL
  UNIQUE (studio_id, roasted_lot_id, location_id)

roasted_lot_movements          -- 只追加
  id                  TEXT PK
  owner_id            TEXT/UUID NOT NULL
  studio_id           UUID NOT NULL
  roasted_lot_id      TEXT NOT NULL REFERENCES roasted_lots(id)
  location_id         TEXT NOT NULL REFERENCES locations(id)
  movement_type       TEXT NOT NULL
      -- opening_balance
      -- transfer_out | transfer_in
      -- pack_issue            -- 包装扣工坊散豆（改造现有包装路径）
      -- blend_in | blend_out
      -- store_cup_sale
      -- deposit_intake_in | deposit_redeem_out | deposit_return_out
      -- stocktake_adjust
      -- reversal
  direction           TEXT NOT NULL CHECK (direction IN ('in', 'out'))
  quantity_grams      INTEGER NOT NULL CHECK (quantity_grams > 0)
  quality_status      TEXT NOT NULL
  balance_after_on_hand INTEGER NOT NULL CHECK (balance_after_on_hand >= 0)
  reference_type      TEXT NULL     -- roasted_transfer | store_sale | stocktake | production_run | bean_deposit_tx | reversal
  reference_id        TEXT NULL
  notes               TEXT NULL
  created_at          TIMESTAMPTZ NOT NULL

  INDEX (studio_id, roasted_lot_id, created_at)
  INDEX (studio_id, location_id, created_at)
```

不变式：

```text
roasted_lots.on_hand_grams
  = SUM(roasted_lot_balances.on_hand_grams WHERE roasted_lot_id = 该 Lot)
  = 期初至当前该 Lot 全部流水按方向加减的结果

custody 仓位的余额不得计入可售。
仅 quality_status = released 的数量可调入吧台或用于杯售。
（P0 熟豆仍是 Lot 级质量状态，与现状一致；不在本轮为熟豆新增质量分层列。）
```

成品若启用门店整包，对称增加：

```text
finished_lot_balances
  id, owner_id, studio_id
  finished_lot_id     TEXT NOT NULL REFERENCES finished_lots(id)
  location_id         TEXT NOT NULL REFERENCES locations(id)
  on_hand_bags        INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_bags >= 0)
  UNIQUE (studio_id, finished_lot_id, location_id)
```

`finished_lot_movements` 增加 `location_id`（可空以兼容历史批发流水），门店相关新流水素性必填仓位。`movement_type` 增补：`transfer_out` / `transfer_in` / `store_sale` / `deposit_intake_out`。`finished_lots.on_hand_bags` 同样改为各仓合计投影。不启用门店整包则可不建余额表，批发路径维持现状。

### 4.4 调拨单

```text
roasted_transfers
  id                  TEXT PK
  owner_id, studio_id
  code                TEXT NOT NULL
  status              TEXT NOT NULL CHECK (status IN ('draft', 'posted', 'reversed'))
  from_location_id    TEXT NOT NULL REFERENCES locations(id)   -- P0：必须是工坊仓
  to_location_id      TEXT NOT NULL REFERENCES locations(id)   -- P0：必须是门店吧台
  idempotency_key     TEXT NOT NULL
  notes               TEXT NULL
  created_by_member_id TEXT NOT NULL
  posted_at           TIMESTAMPTZ NULL
  posted_by_member_id TEXT NULL
  reversed_by_transfer_id TEXT NULL REFERENCES roasted_transfers(id)
  created_at, updated_at
  UNIQUE (studio_id, code)
  UNIQUE (studio_id, idempotency_key)
  CHECK (from_location_id <> to_location_id)

roasted_transfer_lines
  id                  TEXT PK
  transfer_id         TEXT NOT NULL REFERENCES roasted_transfers(id) ON DELETE CASCADE
  line_no             INTEGER NOT NULL
  roasted_lot_id      TEXT NOT NULL REFERENCES roasted_lots(id)
  quantity_grams      INTEGER NOT NULL CHECK (quantity_grams > 0)
  UNIQUE (transfer_id, line_no)
```

P0 应用层拒绝任何非「工坊 → 吧台」的熟豆调拨方向。不做反向以外的日常调回也可先用冲销完成；若需要「吧台退回工坊」，可用冲销或后续再加反向类型，P0 验收不强制单独「退回」单。

整包调拨（仅当启用门店成品仓）可用平行表 `finished_transfers`，字段同构，数量为袋，方向工坊 → 门店成品仓。也可复用一张 `inventory_transfers` 加 `item_kind`；实施时选一种，不要两套同时上。建议分表，避免袋/克混列。

### 4.5 出品卡与门店销售

```text
drink_cards
  id                  TEXT PK
  owner_id, studio_id
  code                TEXT NOT NULL
  name                TEXT NOT NULL
  default_dose_grams  INTEGER NOT NULL CHECK (default_dose_grams > 0)
  notes               TEXT NULL
  is_active           BOOLEAN NOT NULL DEFAULT TRUE
  created_at, updated_at
  UNIQUE (studio_id, code)

store_sales
  id                  TEXT PK
  owner_id, studio_id
  location_id         TEXT NOT NULL REFERENCES locations(id)
      -- 按杯：吧台；整包：门店成品仓（或未启用分仓时的工坊仓，须在过账时明确）
  code                TEXT NOT NULL
  status              TEXT NOT NULL CHECK (status IN ('draft', 'posted', 'reversed'))
  sold_on             DATE NOT NULL
  channel             TEXT NOT NULL DEFAULT 'walk_in'
      CHECK (channel IN ('walk_in', 'takeaway', 'manual', 'csv_import'))
  source              TEXT NOT NULL DEFAULT 'manual'
      CHECK (source IN ('manual', 'csv_import'))
  external_order_no   TEXT NULL
  idempotency_key     TEXT NOT NULL
  payment_note        TEXT NULL          -- 只记录，不处理支付
  amount_minor        INTEGER NULL       -- 可空；不表示已收款
  currency_code       TEXT NOT NULL DEFAULT 'CNY'
  notes               TEXT NULL
  created_by_member_id TEXT NOT NULL
  posted_at           TIMESTAMPTZ NULL
  posted_by_member_id TEXT NULL
  reversed_by_sale_id TEXT NULL REFERENCES store_sales(id)
  created_at, updated_at
  UNIQUE (studio_id, code)
  UNIQUE (studio_id, idempotency_key)
  -- CSV 防重：同一来源 + 外部单号最多一张已过账单（空外部单号不参与）
  UNIQUE (studio_id, source, external_order_no) WHERE external_order_no IS NOT NULL AND status = 'posted'

store_sale_lines
  id                  TEXT PK
  store_sale_id       TEXT NOT NULL REFERENCES store_sales(id) ON DELETE CASCADE
  line_no             INTEGER NOT NULL
  line_kind           TEXT NOT NULL CHECK (line_kind IN ('retail_bag', 'cup'))
  sku_id              TEXT NULL REFERENCES skus(id)
  finished_lot_id     TEXT NULL REFERENCES finished_lots(id)
  quantity_bags       INTEGER NULL CHECK (quantity_bags IS NULL OR quantity_bags > 0)
  drink_card_id       TEXT NULL REFERENCES drink_cards(id)
  drink_card_name     TEXT NULL          -- 过账快照
  roasted_lot_id      TEXT NULL REFERENCES roasted_lots(id)
  entry_mode          TEXT NULL CHECK (entry_mode IN ('cup', 'grams'))
  quantity_cups       INTEGER NULL CHECK (quantity_cups IS NULL OR quantity_cups > 0)
  dose_grams          INTEGER NULL CHECK (dose_grams IS NULL OR dose_grams > 0)
  quantity_grams      INTEGER NULL CHECK (quantity_grams IS NULL OR quantity_grams > 0)
  unit_price_minor    INTEGER NULL
  UNIQUE (store_sale_id, line_no)
  CHECK (
    (line_kind = 'retail_bag'
      AND sku_id IS NOT NULL
      AND finished_lot_id IS NOT NULL
      AND quantity_bags IS NOT NULL
      AND quantity_grams IS NULL
      AND drink_card_id IS NULL)
    OR
    (line_kind = 'cup'
      AND drink_card_id IS NOT NULL
      AND roasted_lot_id IS NOT NULL
      AND entry_mode IS NOT NULL
      AND quantity_grams IS NOT NULL
      AND (entry_mode <> 'cup' OR (quantity_cups IS NOT NULL AND dose_grams IS NOT NULL)))
  )
```

按杯过账前校验：`entry_mode = 'cup'` 时 `quantity_grams = quantity_cups * dose_grams`。

### 4.6 CSV 导入（适配层只留位）

```text
external_item_maps
  id                  TEXT PK
  studio_id           UUID NOT NULL
  source              TEXT NOT NULL DEFAULT 'csv_import'
      CHECK (source IN ('csv_import'))          -- P0 仅此值；将来品牌源在此扩展，现不实现
  external_item_code  TEXT NULL
  external_item_name  TEXT NOT NULL
  maps_to             TEXT NOT NULL CHECK (maps_to IN ('drink_card', 'sku'))
  drink_card_id       TEXT NULL REFERENCES drink_cards(id)
  sku_id              TEXT NULL REFERENCES skus(id)
  UNIQUE (studio_id, source, external_item_name)
  CHECK (
    (maps_to = 'drink_card' AND drink_card_id IS NOT NULL AND sku_id IS NULL) OR
    (maps_to = 'sku' AND sku_id IS NOT NULL AND drink_card_id IS NULL)
  )

pos_import_batches
  id                  TEXT PK
  owner_id, studio_id
  source              TEXT NOT NULL DEFAULT 'csv_import'
  filename            TEXT NULL
  status              TEXT NOT NULL
      CHECK (status IN ('received', 'mapped', 'partially_posted', 'posted', 'rejected'))
  row_count           INTEGER NOT NULL DEFAULT 0
  imported_by_member_id TEXT NOT NULL
  created_at          TIMESTAMPTZ NOT NULL

pos_import_lines
  id                  TEXT PK
  batch_id            TEXT NOT NULL REFERENCES pos_import_batches(id) ON DELETE CASCADE
  line_no             INTEGER NOT NULL
  raw_json            JSONB/TEXT NOT NULL
  map_status          TEXT NOT NULL
      CHECK (map_status IN ('unmapped', 'mapped', 'drafted', 'posted', 'error'))
  store_sale_id       TEXT NULL REFERENCES store_sales(id)
  error_text          TEXT NULL
  UNIQUE (batch_id, line_no)
```

P0 CSV 列（模板）：`sold_on, external_order_no, item_name, quantity, unit, amount_minor, channel, notes`。

- `unit`：`cup` 或 `bag`。
- 未映射行保持 `unmapped`，不得生成已过账单，不得扣库存。
- 已映射行只生成 `store_sales.status = 'draft'`，须人确认后过账。
- `external_order_no` 与已过账单重复则整行 `error`，不二次扣减。

接口适配层留位：应用内保留 `StoreSaleInboundEvent` 形状（来源、外部单号、行、数量、单位），CSV 与手工是仅有的两个实现。不编写美团 / 客如云等客户端，不预留密钥配置项到环境或界面。

### 4.7 寄存

不设 `guest_confirmed_*`、不设秤读数外键。

```text
bean_deposit_accounts
  id                  TEXT PK
  owner_id, studio_id
  customer_id         TEXT NOT NULL REFERENCES customers(id)
  home_location_id    TEXT NOT NULL REFERENCES locations(id)   -- 必须是 custody 仓
  status              TEXT NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'frozen', 'closed'))
  notes               TEXT NULL
  created_at, updated_at
  UNIQUE (studio_id, customer_id)

bean_deposit_holdings
  id                  TEXT PK
  owner_id, studio_id
  account_id          TEXT NOT NULL REFERENCES bean_deposit_accounts(id)
  location_id         TEXT NOT NULL REFERENCES locations(id)   -- custody
  roasted_lot_id      TEXT NULL REFERENCES roasted_lots(id)
  finished_lot_id     TEXT NULL REFERENCES finished_lots(id)
  sku_id              TEXT NULL REFERENCES skus(id)
  remaining_grams     INTEGER NOT NULL CHECK (remaining_grams >= 0)
  roasted_on          DATE NULL
  packed_on           DATE NULL
  intake_on           DATE NOT NULL
  best_before_on      DATE NULL
  source_store_sale_id     TEXT NULL REFERENCES store_sales(id)
  source_store_sale_line_id TEXT NULL REFERENCES store_sale_lines(id)
  intake_bags         INTEGER NULL          -- 若由整包收存，快照袋数
  grams_per_bag_snapshot INTEGER NULL       -- 收存时 SKU 净含量
  created_at, updated_at
  CHECK (remaining_grams = 0 OR roasted_lot_id IS NOT NULL OR finished_lot_id IS NOT NULL)

bean_deposit_transactions          -- 只追加
  id                  TEXT PK
  owner_id, studio_id
  account_id          TEXT NOT NULL REFERENCES bean_deposit_accounts(id)
  holding_id          TEXT NOT NULL REFERENCES bean_deposit_holdings(id)
  tx_type             TEXT NOT NULL
      CHECK (tx_type IN ('intake', 'redeem', 'return_to_guest', 'stocktake_adjust', 'reversal'))
  direction           TEXT NOT NULL CHECK (direction IN ('in', 'out'))
  entry_mode          TEXT NULL CHECK (entry_mode IN ('cup', 'grams'))
  quantity_cups       INTEGER NULL
  drink_card_id       TEXT NULL
  drink_card_name     TEXT NULL
  dose_grams          INTEGER NULL
  quantity_grams      INTEGER NOT NULL CHECK (quantity_grams > 0)
  expired_at_posting  BOOLEAN NOT NULL DEFAULT FALSE
  expired_ack         BOOLEAN NOT NULL DEFAULT FALSE
  staff_member_id     TEXT NOT NULL
  balance_after_grams INTEGER NOT NULL CHECK (balance_after_grams >= 0)
  idempotency_key     TEXT NOT NULL
  notes               TEXT NULL
  created_at          TIMESTAMPTZ NOT NULL
  UNIQUE (studio_id, idempotency_key)
  CHECK (expired_at_posting = FALSE OR expired_ack = TRUE)
```

`holdings` 与 custody 实物余额必须能对账：同一 Lot 在 custody 的 `roasted_lot_balances.on_hand_grams`（及如有的成品袋折克）应等于该 Lot 所有 holding 的 `remaining_grams` 之和。可售查询禁止读取 custody。

### 4.8 不在 P0 / P1 建立的表

`scale_devices`、`scale_readings`，以及任何点单品牌的凭证表、推送订阅表：不建。若将来做称量或 API，另开方案。

------------------------------------------------------------------------

## 5. 关键流水规则

下列每一步都在单一事务内完成；任一步失败则整单回滚，API 不得对客户端声称已过账。

### 5.1 工坊 → 吧台调拨过账

前置：单据草稿；操作者为老板或管理（店员、烘豆师默认不可过账出工坊，见第 6 节）；源仓是工坊，目标是吧台；每行克数为正整数；Lot 存在、`quality_status = 'released'`；源仓可用克数 ≥ 调出克数；幂等键未成功过账过。

过账（每行）：

1. 锁定源、目标 `roasted_lot_balances`（无目标行则先插 0）。
2. 源仓 `on_hand_grams -= qty`，不得为负。
3. 写 `roasted_lot_movements`：`transfer_out` / `out` / `location = 工坊` / `balance_after = 源仓新余额` / `reference = 本调拨单`。
4. 目标仓 `on_hand_grams += qty`。
5. 写 `transfer_in` / `in` / `location = 吧台` / `balance_after = 目标新余额`。
6. `roasted_lots.on_hand_grams` 不变（仓位转移），但仍须等于各仓合计。
7. 单据 `posted`，写 `audit_logs`：`roasted_transfer.post`。

冲销：新建 `reversed` 关系的调拨单，方向相反（吧台出、工坊进），校验吧台仍有足够未售出数量（已被杯售扣掉则冲销失败，须改用差异处理，不得把已卖的豆冲回工坊）。

### 5.2 门店销售过账

**按杯行：** 吧台该 Lot 可售克数 ≥ `quantity_grams`；Lot 已放行；换算公式成立。过账：吧台余额减克数；写 `store_cup_sale` / `out`；销售单 `posted`；审计 `store_sale.post`。

**整包行（若启用）：** 门店成品仓（或约定仓位）该 Lot 已放行未预留袋数 ≥ `quantity_bags`。过账：成品仓袋数减少；写 `finished_lot_movements.movement_type = 'store_sale'`；更新分层时不得把预留吃掉（规则同现有发货）。

销售冲销：反向流水把豆或袋退回原仓，条件是冲销后余额合法。已转成寄存的销售行不得直接冲销销售，须先冲销收存。

与 CSV：确认过账时再次校验映射与幂等。未确认草稿不进入「今日理论库存」。

### 5.3 每日盘点过账

范围 `scope_kind = 'store_daily'`。P0 日盘覆盖：门店吧台可售熟豆（按 Lot 一行）、寄存柜（按 holding 一行）。若启用门店整包，再加门店成品仓按成品 Lot 一行。工坊全盘仍走原盘点入口，不在门店日盘里做生豆。

流程：

1. 创建草稿时按当前余额写入 `system_qty`（理论账面 = 截至此刻已过账流水的投影）。
2. 店员录入 `counted_qty`（整数，可为 0）。差异 = 实盘 − 账面。可分次保存草稿。
3. 提交前：有差异的行必须选 `reason_code`；无差异原因可空。
4. 提交时重新读取余额。若与行上 `system_qty` 不一致（盘点期间又过账了销售/调拨/核销），拒绝过账并提示「账面已变化，请刷新账面后重审」，不得用过期理论值调库存。
5. 仅草稿可过账；店员可提交待审，过账权见第 6 节（P0：老板/管理过账）。
6. 差异为 0 的行不写调整流水。
7. 可售行：写 `stocktake_adjust`（熟豆或成品），方向：盘盈 `in`、盘亏 `out`，更新对应仓位余额。盘亏不得超过该仓可用（且成品不得低于预留）。
8. 寄存行：同步写 `bean_deposit_transactions.tx_type = 'stocktake_adjust'` 与 custody 实物流水，调整该 `holding.remaining_grams`。禁止用可售吧台豆去填平寄存差异，也禁止反向填平。
9. 盘点单 `posted`，审计 `stocktake.post`。不得直接 UPDATE 余额而不写流水。现有页面「创建即过账」和写死 `isDemo: true` 不得带入门店日盘。

原因编码（可在设置中增补，已过账行保留当时编码）：

```text
brew_loss          冲调损耗
spill              洒豆 / 报损
sample_or_self     样品 / 自用
unposted_sale      未及时出库的销售
deposit_miscount   寄存未登记或误计入可售
count_error        盘点录入错误
other              其他（必须加文字说明）
```

P0 不做拆包，故不设「拆包损耗」原因。

### 5.4 寄存收存与核销

**收存：** 来源必须是已过账、尚未收存过的门店销售行（幂等：一行销售最多生成一条 intake）。

- 整包收存：可售成品出库已在销售时完成；收存再把对应克数（`bags * grams_per_bag_snapshot`，快照取当时 `skus.net_weight_grams`）记入 holding，实物从可售仓转入 custody（成品袋或能追溯到的熟豆克数）。不得只减可售而不建 holding，也不得未销售就把可售改为寄存。
- 若将来有「按克售出再寄存」，同样先销售后收存。P0 以整包购买后寄存为主路径；按克收存若暂无销售行类型，不先做。

收存过账：holding `remaining_grams` 增加；`tx_type = 'intake'` / `in`；custody 实物流水 `deposit_intake_in`；审计 `deposit.intake`。该数量从可售口径消失。

**核销（免费冲煮）：** 账户 `active`；持有剩余 ≥ 本次克数；默认 `entry_mode = 'cup'`，可改为 `grams`；店员本人确认。过期则必须 `expired_ack = true`。

过账：

1. `remaining_grams -= qty`，不得为负。
2. `bean_deposit_transactions`：`redeem` / `out`，记录店员、入口模式、杯数、出品卡快照、dose、克数、是否过期及已勾选、过账后剩余。
3. custody 实物：`roasted_lot_movements`（或成品对应流水）`deposit_redeem_out` / `out`。
4. **不**扣吧台可售，**不**产生收款，**不**要求客人确认。
5. 审计 `deposit.redeem`。

剩余带走（`return_to_guest`）：可选 P0：将剩余清零，custody 出库，不退回可售。若不做，列入 P1。客人放弃并报损须用盘点或后续报损单，不得默认可售。

核销冲销：仅当误操作且 custody 数量仍能加回该 holding 时允许，写 `reversal`。

------------------------------------------------------------------------

## 6. 角色权限矩阵

新增 `staff`（店员）。烘焙配方（`recipes` / `recipe_versions` / `recipe_ingredients` / `packaging_bom_lines` 等现有配方明细）对店员与只读一样**不可见**。出品卡是门店用量，不是烘焙配方：店员可读取已启用出品卡以录销售和核销，不可新建或改克数。

| 动作 | 老板 | 管理 | 烘豆师 | 店员 | 只读 |
|------|------|------|--------|------|------|
| 查看门店工作台、日报、寄存剩余、销售/调拨/盘点已过账单 | 是 | 是 | 是 | 是 | 是 |
| 手工录入门店销售（草稿与过账） | 是 | 是 | 否 | 是 | 否 |
| 寄存开户、收存、核销（过账） | 是 | 是 | 否 | 是 | 否 |
| 门店日盘：录入实盘、保存草稿、提交待审 | 是 | 是 | 否 | 是 | 否 |
| 门店日盘：差异过账 | 是 | 是 | 否 | 否 | 否 |
| 工坊 → 吧台调拨过账、调拨冲销 | 是 | 是 | 否 | 否 | 否 |
| 销售/核销/收存冲销 | 是 | 是 | 否 | 否 | 否 |
| CSV 上传、映射维护、确认导入草稿过账 | 是 | 是 | 否 | 否 | 否 |
| 出品卡新建/改克数、期限天数等门店设置 | 是 | 是 | 否 | 否 | 否 |
| 读取出品卡名称与默认克数（作业用） | 是 | 是 | 是 | 是 | 是 |
| 烘焙配方明细（现有 `canReadRecipeDetails`） | 是 | 是 | 是 | **否** | 否 |
| 发布配方、生豆入库、烘焙过账、包装过账、批发预留/发货 | 维持现状（老板/管理；烘豆师可写业务） | 同左 | 同现有 `canWriteBusiness` | **否** | 否 |
| 邀请/改成员 | 是 | 是 | 否 | 否 | 否 |

说明：

- 不得把店员并入现有 `canWriteBusiness`，否则店员会获得烘焙与生豆入库等写权限。
- 建议新谓词：`canWriteStorefront`（老板 / 管理 / 店员）、`canPostStoreAdjustments`（老板 / 管理，含日盘过账、冲销、调拨）、`canManageStoreSettings`（老板 / 管理）。
- 烘豆师可看门店台账以便了解吧台要豆，但不能在门店过账；调拨由管理/老板执行。
- 导航：店员只看到门店工作台、销售、日盘、寄存，以及只读的熟豆/吧台库存；不出现配方、实验、建议引擎、成员管理。只读角色同样看不到配方。

------------------------------------------------------------------------

## 7. 关键页面与手机流程

遵循现有 UI 规范：桌面 1440，手机 390 单列，底部主操作，触控 44px（`min-h-11`）。在「经营」下增加「门店」分组，不改烘焙工作台主路径。所有过账页都是「填单 → 摘要确认 → 提交」，禁止一键静默过账。

### 7.1 页面清单（P0）

| 路由建议 | 用途 | 店员 |
|----------|------|------|
| `/store` | 工作台：今日已过账杯数/克数/整包、待确认导入（只读提示）、即将到期与已过期寄存、今日是否已日盘 | 是 |
| `/store/sales/new` | 手工录销售 | 是 |
| `/store/sales`、`/store/sales/[id]` | 列表与详情（冲销按钮仅管理/老板） | 是（只读冲销） |
| `/store/transfers/new` | 工坊 → 吧台调拨 | 否（仅管理/老板） |
| `/store/transfers` | 调拨列表 | 是（只读） |
| `/store/stocktakes/new` | 门店日盘录入 | 是 |
| `/store/stocktakes/[id]` | 审阅、刷新账面、过账 | 过账仅管理/老板 |
| `/store/deposits`、`/store/deposits/[id]` | 账户、剩余、流水、到期标记 | 是 |
| `/store/deposits/[id]/redeem` | 核销确认 | 是 |
| `/store/deposits/intake` | 从已过账销售收存 | 是 |
| `/store/imports` | CSV 上传、映射、确认过账 | 否 |
| `/store/settings` | 仓位绑定、期限天数（待填）、出品卡 | 否 |

### 7.2 手机：按杯销售

1. 工作台底部「记一笔销售」。
2. 选出品卡（显示默认克数）→ 输入杯数（默认 1）→ 系统出示克数。
3. 可展开「改按克」：改为手输克数，杯数可空，须能返回按杯。
4. 选择吧台 Lot（列出可用克数，旧豆在上）。可用不足则不可提交。
5. 确认页：品名、杯或克、Lot、扣减克数、可选金额备注。底部「确认出库」（44px）。
6. 成功回到工作台，今日杯数/克数已更新。失败原单保留为草稿或提示原因，不假称已扣。

整包销售：选 SKU 与成品 Lot、袋数，确认扣袋。不经过出品卡。

### 7.3 手机：日盘

1. 工作台「今日盘点」。若已有当日草稿则打开，否则生成账面行。
2. 单列：品名 / Lot 或客人持有、账面、实盘输入框、差异（自动）。寄存行标注「客户资产」。
3. 底部「保存草稿」。差异行未选原因时，「提交待审」不可用。
4. 店员提交后看到「待管理确认」。管理打开同一单，可「刷新账面」，确认页列出差异合计，底部「确认过账」。
5. 账面变化被拒绝时，展示新账面与已填实盘，店员改原因后再提交。

### 7.4 手机：寄存核销

1. 用姓名或手机号（若有）找到账户，看剩余克数、大约杯数、到期状态。
2. 默认进入按杯：选出品卡、杯数、（可改）持有 Lot。出示将扣克数与扣后剩余。
3. 可改按克。已过期持有在行上标红，确认页出现必勾项「已过期仍核销」。
4. 底部「确认核销」。提交后展示新剩余，并留下含店员姓名与时间的记录，无需客人签字。

### 7.5 调拨（管理，桌面或手机）

选工坊已放行 Lot 与克数 → 确认页注明「从工坊到门店吧台」→ 过账。吧台可售立即增加。店员在销售页即可看到新的可用克数（只读等待即可，无审批流以外的第二步）。

------------------------------------------------------------------------

## 8. P0 范围与验收标准

实施前仍须用户确认代码基线与开工授权。下列验收在获准开发并完成实现后执行，不是现在的开发许可。

### 8.1 范围清单

做：第 1 节所列七项；包装/拼配扣熟豆改为走 `roasted_lot_movements` 与工坊仓余额；存量熟豆期初入工坊仓；店员角色与导航；CSV 模板导入；接口适配层类型留位。

不做：称量、品牌点单 API、拆零售袋、多店、支付、对外消息、客人确认、吧台与工坊之外的日常调拨方向、把店员并入 `canWriteBusiness`。

### 8.2 验收标准

**库存基础**

- 任一熟豆 Lot：各仓余额之和 = `roasted_lots.on_hand_grams` = 流水重算结果。
- 包装一笔成功后，工坊仓减少的克数有对应 `pack_issue` 流水，无「只改余额不写流水」。
- custody 仓数量不出现在杯售可选 Lot、批发可预留、可售汇总中。

**调拨**

- 只能工坊 → 吧台；源不足、未放行、店员账号，均失败且不写半边账。
- 过账后工坊减少、吧台增加、合计不变；冲销在吧台余量足够时对称加回。
- 重复提交同一幂等键不第二次扣减。

**销售**

- 按杯：吧台克数按快照克数减少，有 `store_cup_sale` 流水；改按克时按手输克数扣。
- 修改出品卡默认克数后，历史已过账单的 `dose_grams` / `quantity_grams` 不变。
- 整包（若启用）：只扣约定成品仓，不影响吧台克数，也不把预留袋卖掉。
- CSV 未映射行零扣库存；重复 `external_order_no` 不过账。

**日盘**

- 理论账面来自已过账流水，不含草稿。
- 有差异无原因不能过账；过账写调整流水；无「创建即过账」、无写死演示标记。
- 盘点中发生新的销售再过账，须被拒绝并要求刷新。
- 寄存差异只调 holding + custody，可售行只调吧台/成品。

**寄存**

- 收存后可售减少（若尚未在销售扣减则本步扣尽并转入）、holding 增加，可售列表看不到该豆。
- 默认按杯核销，可改按克；流水有店员、时间、快照；无客人确认字段要求。
- 配置天数为空白时不自动到期、不拦截。
- 填入天数与起算日后，到期持有在工作台提醒；不勾选「已过期仍核销」不能过账；勾选后可以过账并记 `expired_ack`。
- 不发送任何外部消息。
- 核销不减吧台可售。

**角色**

- 店员能完成销售、核销、日盘录入；不能调拨出工坊、不能盘点过账、不能改出品卡或期限、不能看烘焙配方页面与配方 API。
- 只读不能改任何门店库存。
- 烘豆师不能门店过账，能看台账，配方权限与现有一致。

**体验与安全**

- 390 宽主流程单列可用，主按钮高度至少 44px，无横向溢出。
- 不处理付款。金额可空。
- 自动化测试覆盖：调拨守恒、杯售扣吧台、核销扣 custody 不扣吧台、过期须确认、幂等、盘点差异流水、店员权限拒绝配方与调拨。

------------------------------------------------------------------------

## 9. P1 与更后（已按拍板收缩）

**P1（仍不接秤、不接点单 API）** 可选：门店日报（理论消耗 vs 实盘 vs 原因）、班中报损/样品快速单、寄存剩余带走单（若 P0 未做）、导入体验打磨、盘点过账纳入与 r8.2 同类的原子写路径规划（迁移仍须另确认）。

**更后期可选，须新方案与新授权：** 某家点单系统 API；称量只读采集；多店；班次盘点；客人只读查询剩余。称量若重开，原则仍是只读、人确认后才入账、不向设备下发控制指令。不把这些做进本 v2 的 P1 排期。

------------------------------------------------------------------------

## 10. 风险

1. 熟豆无流水、无分仓是最大结构风险。P0 若不先改造包装/拼配扣减，门店调拨会与生产互相覆盖。
2. Postgres 与 SQLite 成品分层不一致，r8.2 迁移仍未获准。门店实施须选定基线并对齐本地 schema，但不能把本方案当作执行那两条旧迁移的授权。
3. 逻辑仓位若把寄存与吧台合成一个「门店仓」，会把客人的豆卖掉。验收必须卡住可售口径。
4. CSV 重复导入或错误映射会造成重复出库。靠外部单号、未映射不入账、只过账已确认草稿。
5. 盘点过程中的并发销售会导致账面过期，提交时必须重校验。
6. 袋与克、杯与克混用。账本只记整数克或整袋；杯只是输入与展示。
7. 期限天数未填时没有到期提醒，容易误以为「没有过期」。工作台应明示「期限未配置 / 该笔未登记到期日」，不得假装全部正常。
8. 店员若复用 `canWriteBusiness` 会得到工坊写权限。必须新谓词。
9. 客人联系方式与 CSV 中的个人信息仅限店内查找，不出现在对外内容，不自动发送。
10. UI v2 与 AI v1.2 尚未整合。开工须由用户指定单一代码基线，避免在未合并分支上各做一份。
11. 整包是否在门店零售尚未最终一句确认（见第 13 节）。若实际上不卖整包，应关闭 `STORE_FG` 与整包销售，以免做多余分仓。

------------------------------------------------------------------------

## 11. 建议开工顺序（获准开发之后）

1. 角色枚举与权限谓词、导航过滤（含配方对店员不可见的测试）。
2. 仓位类型、`store_settings`、熟豆余额/流水、存量期初、改造包装/拼配写流水。
3. 工坊 → 吧台调拨。
4. 出品卡与按杯（可改按克）销售。
5. 门店日盘（含刷新账面与原因）。
6. 寄存账户、收存、核销、到期状态（天数留空可运行）。
7. CSV 导入与映射，适配层仅留位。
8. 若确认门店零售整包：再做成品分仓与整包销售/调拨。

每步仍只在获准的本地分支进行；push、PR、部署、迁移另候确认。

------------------------------------------------------------------------

## 12. 称量与点单 API（非本版本排期）

称量：用户已决定不接秤。P0 / P1 不设计设备表、采集页或浏览器蓝牙方案。将来若要做，另开方案，且只读采集、人确认后入账。

点单 API：用户已决定暂时手工记账。P0 仅手工 + CSV。代码上只保留内部事件形状，不实现、不联调、不配置任何第三方开放平台。v1 附录中的品牌链接不再作为本版本工作项。

------------------------------------------------------------------------

## 13. 仍需用户决定的剩余问题（尽量少）

已拍板事项不再提问。还需要的是：

1. **寄存期限的两个数字（配置，待填）：** `deposit_shelf_life_days`（到期天数）和 `deposit_reminder_lead_days`（提前几天提醒）。未填之前系统可运行，只是不自动算到期、不提醒。起算日建议为烘焙日（`roasted_on`），若应改为包装日或收存日，请一并指出。
2. **门店是否零售整包？** 若卖，成品是否从工坊调拨到门店成品仓后再卖。若不卖，P0 不做成品分仓与整包门店销售，寄存收存路径再改为「仅记录已发生的整包销售来源」（例如在工坊或批发售出后转入门店寄存）——这种情况也请说明豆子是在哪卖、再如何放到店里。
3. **各出品卡的默认每杯克数** 由店里在上线前维护，方案不代填。不是阻断设计的问题，但是功能要用起来必须有。

实施层面另需一次确认（不是业务拍板）：以哪条已有代码基线开工，以及是否授权开始只在本地写代码（仍不 push、不部署、不执行迁移）。


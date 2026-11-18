# 三兄弟咖啡烘焙管理平台 · 门店运营功能方案 v3.3

- 文档：`store-ops-plan-v3.3-20261118.md`
- 基于：`/workspace/threebro/reviews/store-ops-plan-v3.2-20261118.md`（**v3.2 原文保留，不覆盖**）。v3.1、v3、v2、v1 同样保留。
- 日期：2026-11-18（Asia/Shanghai）
- 状态：针对 v3.2 评审的小修订，**不再增加功能**。只修订设计文档，不改业务代码、迁移、配置，不改 `/workspace/threebro/integration/`，不 push、不开 PR、不合并、不部署、不执行迁移。未获用户确认基线并授权前，不得据此开工写代码。
- 开工基线：**待用户确认**。GitHub `main` 是 r8.1（`3ba847f`），门店与 r8.2 均未合入。候选本地分支 `local/integration-ui-ai-v1`（HEAD 记录为 `e44710d`）**不是 main**，不得与 main 混为一谈。两条 r8.2 迁移仍不得执行。

实施与验收以本文覆盖之处为准；未改写的部分仍遵 v3.2 / v3.1，冲突处以 **v3.3** 为准。

------------------------------------------------------------------------

## A. 相对 v3.2 的修改点

1. **统一批次取消规则**，消除 v3.2 第 1.4 节前后矛盾。`draft` / `ready`：未实际投豆且领料已退尽则可取消。`roasting`：同样条件才可取消，否则只能正常完批或异常完批。`awaiting_review`：**禁止取消**（包括零投豆）；已有实际投豆只能完批或异常完批。全文按此统一。订单状态与批次状态必须在**同一个事务**中同步变更。
2. **部分交付**：订单的生产状态不再兼管交付数量。增加 `output_grams`、`delivered_grams`、`deposited_grams`、`remaining_grams`，且 `remaining = output − delivered − deposited`。每次交付或转寄存各写一条带幂等键的明细，不得超过剩余量。剩余为 0 才能进入最终履约状态 `fulfilled`；进行中为 `partially_fulfilled`。用「1kg 生豆、出豆 800g、交付 300g、再交付 200g、转寄存 300g」走通示例。映射表与转换规则同步更新。不再使用订单状态 `delivered` / `deposited`。
3. 异常完批重复提交必须幂等，并写测试用例。
4. 多行盘点任一，行版本冲突则整单回滚，并写测试用例。
5. 补充退货已放行后再冲销的处理规则。
6. 明确成本快照精度、舍入规则和补录权限。
7. 明确作废关联销售记录后，允许为同一现烘订单重新生成一张有效销售单；唯一约束只作用于有效记录。

已拍板范围与数字不变：默认 18g、保质期 300 天、每 30 天系统内提醒、一个门店、不接秤、不接点单 API、不处理付款、不向烘焙机发控制指令。P0 仍不增加 v3.2 已冻结的功能。

------------------------------------------------------------------------

## B. 开工基线（待用户确认）

| 项 | 说明 |
|----|------|
| GitHub `main` | r8.1，`3ba847f`。不是门店开发已经合入的代码。 |
| 候选实施基线 | 本地 `local/integration-ui-ai-v1`（`e44710d`）。含 UI V2 P0 与 AI V1.2 及 r8.2 **文件**。未 push、未部署、**不是 main**。 |
| 迁移 | `20261116_r82_accept_studio_invite.sql`、`20261116_r82_inventory_rpc.sql` 不得执行。门店新表另写迁移，须另确认。 |
| 开工条件 | 用户明确指定基线并授权本地开发之后，才进入阶段一。确认前不得把候选分支或 r8.2 函数当成已在 main 存在。 |

v3.1 第 1.3 节对照表仍然有效。

------------------------------------------------------------------------

## 1. 现烘状态机（v3.3 统一稿）

### 1.1 两套状态，互不混用

- **生产生命周期**记在 `fresh_roast_orders.production_status`（下文若称「订单生产状态」即此字段）。取值：`draft` / `confirmed` / `scheduled` / `in_roast` / `completed` / `aborted` / `cancelled`。
- **履约进度**记在 `fulfillment_status` 与克数字段（第 2 节），取值：`not_applicable` / `pending` / `partially_fulfilled` / `fulfilled`。**删除**订单状态 `delivered`、`deposited`。
- 批次状态（仅 `purpose = fresh_roast`）：`draft` / `ready` / `roasting` / `awaiting_review` / `completed` / `aborted` / `cancelled`。`aborted` 仍是专用异常终态，不得用 `cancelled` 表示零产出或设备故障。

| 订单生产状态 | 对应批次状态 | 履约状态 | 含义 |
|--------------|--------------|----------|------|
| `draft` | 无批次，或批次 `draft` | `not_applicable` | 未确认，未锁生豆 |
| `confirmed` | `ready` | `not_applicable` | 已确认并预留，可排产 |
| `scheduled` | `ready` | `not_applicable` | 已预约，未开焙 |
| `in_roast` | `roasting` 或 `awaiting_review` | `not_applicable` | 已开焙或待复核，尚未完批/异常完批 |
| `completed` | `completed` | 先为 `pending`，随后可为 `partially_fulfilled` 或 `fulfilled` | 数量闭合且有可交付出豆 |
| `aborted` | `aborted` | `not_applicable` | 异常完批，无可交付熟豆 |
| `cancelled` | 无批次，或批次 `cancelled` | `not_applicable` | 普通取消：从未实际投豆，领料已退尽，预留已释放 |

`awaiting_review` 在订单侧仍显示为 `in_roast`。

**任何一次把订单生产状态或批次状态写入终态或彼此切换的操作，必须在同一个服务端事务（或单一 RPC）里同时提交。** 禁止先改批次再单独改订单，或相反，留下不一致。失败则两侧一起回滚。

### 1.2 统一的「可普通取消」条件

全文只使用下列条件，不再出现互相否定的句子。

```text
可普通取消 =
  尚未录入实际投豆（actual_input_grams 为空或未过账）
  且 已领料已全部退回（净领料 = 0）
  且 预留已释放或本来没有预留
```

一旦存在实际投豆，或存在未退净领料，或已做带原因的生豆消耗调整：禁止 `cancelled`，只能正常完批（`completed`）或异常完批（`aborted`）。

按批次状态套用：

| 批次状态 | 可否 → `cancelled` | 否则 |
|----------|-------------------|------|
| `draft`、`ready` | 满足「可普通取消」则可以 | 不满足则保持原状，不得强行取消 |
| `roasting` | **仅当**满足「可普通取消」时可以（例如刚开焙、尚未投豆、领料已退尽） | 否则只能 `completed` 或 `aborted`，禁止取消 |
| `awaiting_review` | **一律禁止** | 已有实际投豆：只能完批或异常完批。零投豆亦不得取消，见下 |

**`awaiting_review` 禁止取消的理由：** 该状态表示开焙之后进入重量复核，已经离开待命阶段。若允许再标普通 `cancelled`，会与「从未开焙、账上无消耗」混淆。进入 `awaiting_review` 的前置必须是已录入 `actual_input_grams > 0`；不得在零投豆时进入复核。若错误进入，须补录并按第 8.1 节（v3.1）闭合数量后走完批或异常完批，不得普通取消。

订单侧与上表同步（同一事务）：

```text
draft / confirmed / scheduled → cancelled
  仅当批次不存在，或批次按上表成功改为 cancelled，且预留已释放

in_roast → cancelled
  仅当对应批次按上表从 roasting 普通取消成功（未投豆且领料已退尽）
  awaiting_review 下的 in_roast 禁止这条路径

in_roast → completed | aborted
  按产出走正常完批或异常完批；两侧状态同时写入

completed / aborted / cancelled 为生产终态，不再互转
```

禁止用 `cancelled` 表示零产出或设备故障；禁止批次停在 `roasting` 而订单已结束；禁止订单 `cancelled` 而批次仍为 `roasting` / `awaiting_review` / `completed` / `aborted`。

### 1.3 生产状态允许与禁止的转换（订单）

允许：

```text
draft       → confirmed | cancelled
confirmed   → scheduled | in_roast | cancelled
scheduled   → in_roast | cancelled
in_roast    → completed | aborted | cancelled   -- cancelled 仅 1.2 中 roasting 可取消的情形
completed   不再变为 delivered/deposited；履约见第 2 节
```

禁止：

```text
in_roast（批次为 awaiting_review）→ cancelled
in_roast → fulfilled / partially_fulfilled     -- 须先完批
completed → aborted | cancelled
aborted → completed | cancelled | 任何履约状态
cancelled → 复活为 confirmed（须新开一单）
draft → in_roast | completed | aborted
```

### 1.4 批次允许与禁止的转换（现烘）

允许：

```text
draft     → ready | cancelled
ready     → roasting | cancelled
roasting  → awaiting_review | completed | aborted | cancelled
            -- cancelled 仅当满足「可普通取消」
awaiting_review → completed | aborted
            -- 禁止 cancelled
```

禁止：

```text
awaiting_review → cancelled
roasting → cancelled（不满足「可普通取消」时）
completed → aborted | cancelled
aborted → completed | cancelled | roasting
任意终态 → roasting
用 cancelled 表示零产出或设备故障
```

异常完批服务仍为 `abortFreshRoast`，不得复用普通取消。前置、流水、快照、原因与操作人同 v3.2 第 1.2 / 第 2 节；批次与订单在同一事务中都写成 `aborted`。

### 1.5 异常完批幂等（测试）

`abortFreshRoast` 必须带幂等键。同一工作室、同一现烘订单、同一幂等键重复提交：返回首次成功结果，**不**第二次写生豆消耗流水、不重复改状态、不重复写快照。首次已成功后，用不同幂等键再提交应得到「已是 aborted」的冲突/幂等成功，仍不写第二套流水。

测试用例（阶段三必测）：

1. 按 v3.2 示例 A 成功异常完批一次，断言预留 1000、退料 100、消耗 900、产出 0，状态均为 `aborted`。
2. 用同一幂等键再调用一次，HTTP 成功或明确的幂等成功；流水条数、余额、状态与第一次完全相同。
3. 用新幂等键再调用，不新增消耗流水，订单仍为 `aborted`。

------------------------------------------------------------------------

## 2. 履约数量与部分交付

### 2.1 原则

订单生产状态只表示生产生命周期（第 1 节）。交付和转寄存的**数量**不靠生产状态表达，而靠履约字段与明细。

完批成功且下豆 > 0 时：

```text
output_grams      = 完成快照中的下豆总量（此后不变）
delivered_grams   = 累计已交付，初值 0
deposited_grams   = 累计已转寄存，初值 0
remaining_grams   = output_grams − delivered_grams − deposited_grams
fulfillment_status = pending          -- remaining = output
```

恒等式必须始终成立：`remaining_grams = output_grams − delivered_grams − deposited_grams`，且三项累计均 ≥ 0，`delivered + deposited ≤ output`。零产出的 `aborted` 单：`output_grams = 0`，履约为 `not_applicable`，无交付或转寄存。

### 2.2 履约明细

每次交付或每次转寄存各写一行，不得在同一行里混记：

```text
fresh_roast_fulfillment_lines
  id, studio_id, fresh_roast_order_id
  line_no
  kind                    -- deliver | deposit
  quantity_grams          -- 正整数，且 ≤ 过账前 remaining_grams
  idempotency_key         -- UNIQUE (studio_id, idempotency_key)
  -- deposit 时：deposit_account_id、holding_id（过账后填）
  staff_member_id, created_at, notes
```

过账（服务端同一事务）：锁定订单履约数字 → 校验 `quantity_grams ≤ remaining_grams` → 写客户熟豆流水（交付出库或转入 custody 并建 holding）→ 累加 `delivered_grams` 或 `deposited_grams` → 重算 `remaining_grams` → 更新 `fulfillment_status` → 审计。超量或重复键按幂等/校验失败处理，不超扣。

`fulfillment_status`：

```text
pending              remaining = output 且尚未有明细
partially_fulfilled  0 < remaining < output
fulfilled            remaining = 0
```

**只有 `remaining_grams = 0` 才能进入 `fulfilled`。** 这是最终履约状态，替代 v3.2 的 `delivered` / `deposited`。部分处理后订单生产状态仍为 `completed`，仅履约状态变为 `partially_fulfilled`。

禁止：一次把订单标成「已交付」却仍有剩余；交货或转寄存超过剩余；对 `aborted` / `cancelled` / 未完批订单履约。

### 2.3 示例：800g 出豆，分两次交付再转寄存

客人委托 1000g 生豆现烘，完批下豆 800g（投豆与净领料已闭合，此处不展开生豆账）。

| 步骤 | 动作 | output | delivered | deposited | remaining | production | fulfillment |
|------|------|--------|-----------|-----------|-----------|------------|-------------|
| 0 | 正常完批 | 800 | 0 | 0 | 800 | `completed` | `pending` |
| 1 | 交付 300g（明细 #1，幂等键 K1） | 800 | 300 | 0 | 500 | `completed` | `partially_fulfilled` |
| 2 | 再交付 200g（明细 #2，K2） | 800 | 500 | 0 | 300 | `completed` | `partially_fulfilled` |
| 3 | 转寄存 300g（明细 #3，K3） | 800 | 500 | 300 | 0 | `completed` | `fulfilled` |

校验：800 − 500 − 300 = 0，方可 `fulfilled`。若步骤 3 误填 301g，拒绝且状态仍为 `partially_fulfilled`、剩余 300g。重复提交 K1 不第二次出库。工作台「待交付」列出 `pending` 与 `partially_fulfilled` 且剩余 > 0 的订单。客户未取货即保持该状态，允许稍后继续交付或转寄存，不自动取消、不变公司可售、不发消息。

交付与转寄存的库存口径仍同 v3.1：待交付是客户资产，不计公司可售；转寄存写入 holding 与 custody，交付则客户熟豆离账。

------------------------------------------------------------------------

## 3. 细节补充

### 3.1 多行盘点冲突：整单回滚（测试）

沿用 v3.2 第 3 节的版本号校验。多行日盘过账时，**任意一行** `system_version` 与当前余额版本不一致：整张盘点单在同一事务中全部回滚，已处理的行也不写调整流水。提示重新载入整单。不得出现「前几行已过账、冲突行失败」的半边账。

测试用例（阶段二必测）：盘点两行（如吧台 Lot A、Lot B）。提交前仅 Lot B 因一笔按杯销售导致版本变化。提交必须失败；Lot A、Lot B 余额与流水与提交前一致；盘点单仍为草稿。

### 3.2 退货已放行后的冲销

退货过账后行处于 `pending_qc` 时，冲销退货：待检层减少，袋按「未退货」离开公司在库（回到销售已出库、不在门店仓的状态），须尚未放行、尚未报损。

质检**合格已放行**（袋已在门店成品仓可售）后再冲销该退货：

- 允许的前提：门店成品仓该 Lot 的已放行未预留袋数 ≥ 本行退货袋数（未被再次售出或调走）。
- 同一事务：从该仓已放行层出库（冲销退货流水），退货单标记 `reversed`，可售减少。不得改写整 Lot 的 `quality_status`。
- 若可售已不足（例如放行后又卖掉），拒绝冲销，须先处理后续销售或另做调整，不得把已卖出的袋再冲回「未退货」。

质检**不合格已报损**的行：禁止用「冲销退货」把报损豆变回可售或变回待检。实物已核销的，只允许另开经管理授权的纠错单并留痕，不作为常规冲销。

### 3.3 成本快照：精度、舍入、补录权限

- 货币最小单位为整数「分」（`*_minor`，CNY）。克数为整数。不得用浮点金额落库。
- `green_unit_cost_per_gram_minor_snapshot`：确认时从该生豆 Lot 当时单位成本拷贝，已是整数分/克则原样冻结。
- `green_bean_cost_minor_snapshot = 四舍五入到整数分（恰好 0.5 分时远离零）` 的（单位成本分/克 × `planned_green_grams`）。
- `actual_input_cost_minor_snapshot`：用**同一**单位成本快照 × `actual_input_grams`，同一舍入规则。不因之后采购价变动而重算。
- 确认时无单位成本：快照留空并标记 `cost_snapshot_missing`，不得用估计值填入。
- **补录权限：** 仅老板、管理。补录须写审计（旧值、新值、原因、操作人、时间）。店员、烘豆师、只读不可补录。补录不改库存流水。本期仍不做财务核算模块。

### 3.4 作废销售记录后可重建关联销售单

「一张现烘订单最多一张**有效**关联销售记录」不变。唯一约束只作用于有效记录（例如 `record_status` 非 `void`，且库存状态非无意义作废）。

已作废（`void`）的关联销售单保留备查，不再占唯一槽位。此后允许为同一现烘订单**新建一张**有效销售单，金额仍只读复制订单上的权威 `amount_minor`，且不得再次扣生豆。有效单存在时，再建或手工录入仍由 UI 提示、服务端拒绝。取消或异常完批仍不删除已发生的生豆消耗。

------------------------------------------------------------------------

## 4. 三阶段门槛、P0 范围与 v3.2 的关系

阶段完成门槛同 v3.2 第 7 节，并增加：阶段二含多行盘点冲突整单回滚用例；阶段三含异常完批幂等用例，以及第 2.3 节的分次交付与转寄存对账。

P0 冻结清单同 v3.2 第 C 节，本文不新增功能。

v3.2 中第 2 节零产出/部分产出流水、第 3 节盘点三类示例、第 4 节退货质检正向流程、第 5–6 节主单与成本快照（被本文细化者除外）、账本权威等仍然有效。凡涉及 `delivered` / `deposited` 订单状态、或「roasting 一律禁止取消」与「未投豆可取消」并存的句子，以本文第 1–2 节为准。

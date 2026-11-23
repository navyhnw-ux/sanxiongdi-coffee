# 代码与数据库风险清单

只读审计，2026-11-23。未连接线上 Supabase，未执行任何 migration，未 `db push`。风险按对库存和订单正确性的影响排序。状态列标明风险出现在哪条线。

| ID | 等级 | 出现在 | 事实 | 后果 | 不要做的事 |
|----|------|--------|------|------|------------|
| R1 | P0 | L1 必现；L2/L3 对非 RPC 写路径仍在 | `withStudioDb`（L1 `src/db/runtime.ts`）每次请求 `pullOwnerData` 后，成功就 `pushOwnerData`。推送对可变表按 `id` upsert 整行。读请求也会推。 | 两台设备交错时，后完成的旧快照覆盖先写入的余额、订单和批次。`inventory_balances` 不是只追加表。 | 不要为了「统一架构」删掉本地 SQLite 服务；先让云端关键写离开快照桥 |
| R2 | P0 | L1 | `withTransaction`（`src/db/client.ts`）只在抛错时 `ROLLBACK`。服务用 `return err(...)` 表示失败。 | 多行领料、过账中途失败会提交已经写入的前几行。L2 `23da9c1` 在 `isResultErr` 时回滚。该提交在开放 PR #3，**未进 main**。 | 不要在未合并回滚修复时打开多行领料 |
| R3 | P0 | L1；L2/L3 的本地路径已把查找放进事务，云端 RPC 未执行 | `reserveFinishedGoods` 在 `BEGIN` 之前按幂等键查询。库存余额更新没有跨进程行锁（SQLite 单文件另说；云端快照无 `FOR UPDATE`）。 | 相同幂等键并发可双预留；两台设备可超卖最后库存。 | 不要把「有幂等键字段」写成「并发已安全」 |
| R4 | P0 | L2/L3 有文件，三条线的线上库都未证实已执行 | `20261116_r82_inventory_rpc.sql` 定义 `r82_post_goods_receipt`、`r82_roast_issue`、`r82_post_shipment` 等，并用 `studio_rpc_idempotency` + `FOR UPDATE`。`20261116_r82_accept_studio_invite.sql` 定义 `accept_studio_invite`。 | 文件在仓库 ≠ 云端函数存在。若把应用切到 RPC 调用而库没有函数，写路径会失败；若仍走快照桥，R1 仍在。远程 migration 9 曾被拆成三份，仓库是单文件，存在漂移可能（`docs/supabase-sync.md`）。本环境未核对远程 `schema_migrations`。 | **禁止**在未单独获准、未先对齐远程历史时执行这两份迁移或 `supabase db push` |
| R5 | P0 | L1 相对 `studios_members` | 云桥按 `owner_id = auth.uid()` 拉写。RLS 迁移改为 `studio_id` + `private.is_studio_member`。本地 API 在无 Supabase 时没有角色。 | 成员看不到主人数据，或把只含自己的空快照推回去。viewer 的配方保密只在 Postgres 策略里，本地模式无效。L2/L3 改为按 `studio_id` 拉，读路径不推，写角色才推；仍依赖未执行的邀请 RPC 与成员行。 | 不要用前端隐藏菜单代替 RLS |
| R6 | P1 | 三条线 | 生豆 `rebuildBalanceFromMovements` 能重放已实现的入库、冲销、放行、预留、领料、退料，且 L1 测试锁定。熟豆 `on_hand_grams`、成品 `on_hand_bags` 由语句直接更新。成品流水不能独立重建预留与质量层。 | 熟豆/成品余额一旦被快照覆盖或漏写流水，无法从流水对回。 | 不要删除现有生豆重算；补流水时加类型，避免重算 switch 漏类型 |
| R7 | P1 | 三条线 | 熟豆放行走杯测提交门禁。`releaseFinishedLotQuality` 直接 `UPDATE finished_lots SET quality_status='released'`，演示种子会调用。退货决议也会改整 Lot 质量。 | 成品可绕过杯测放行。与 v3.3「退货待检不改整 Lot」冲突的是未来门店规则，当前批发代码就是整 Lot。 | 不要把该函数接到门店放行 |
| R8 | P1 | L1 无此列；L2/L3 有 | 损耗原因：L2 服务要求有损耗必须填 `loss_reason`。合并记录写明当时 UI 没传，导致正常烘焙无法存重量；L3 `a405348` 补了透传和「正常失水」。 | 若只合并 L2 服务不合并 L3 表单，生产保存重量会坏。 | 合并时以 L3 的路由+表单+测试为准 |
| R9 | P1 | L3 已知限制 | 多行领料：SQLite 在回滚修复后整单失败；HTTP 仍 409；`r82_roast_issue` 只处理单数量。事件写入核心仍非幂等。 | 不能宣称多 Lot 投料或重复点击事件已在云端安全。 | 不要去掉 409 作为「修复」 |
| R10 | P1 | 三条线 | 配方发布后、已被生产引用则拒绝改配比。订单行只有 `sku_id` 与 `unit_price_minor`，无 `recipe_version_id`，无价格表版本。 | 之后改 SKU 默认价或配方，历史订单解释会漂。 | 不要回溯改已过账订单行 |
| R11 | P2 | 三条线 | 杯测是单一总分体系（十分项 0–10）。无 CVA 四评估，无 ISO 6668 结构，无第二评价员。 | 若把现有总分叫做 CVA 或 SCA 官方分，会把两种体系混在一起。 | 保留现有会话为内部 QC，新体系加表 |
| R12 | P2 | 三条线 | 工作台 L1/L2 使用 `src/data/workbench-demo.ts`。登录文案写「演示数据」。L3 改为账本并在离线时显示「离线台账」。 | 演示 KPI 会被当成今日真实产量。 | 合并 UI 时不要退回演示首页 |
| R13 | P2 | 文档与代码 | 支付、退款、交班、对账闭环没有表、没有 API、没有测试。 | 无 | 任何文档不得写成已实现 |
| R14 | 信息 | 本审计包 | SHA256 清单含 `integration-ui-ai-evidence-e44710d.zip`，上传的 zip 里没有这个文件。bundle 与 `integration-notes.md` 校验通过。 | 不能复核截图证据包 | 向用户要证据包，不把说明里的 233 测试当成我方重跑结果 |
| R15 | 信息 | 远程 | 线上 migration 实际版本未读。 | 「库已经有 studio」或「还没有」都未证实 | 不猜远程状态 |

## 原子性对照（库存与订单）

| 动作 | L1 SQLite | L2/L3 SQLite | 云端（迁移未执行时） |
|------|-----------|--------------|----------------------|
| 入库过账 / 冲销 | 单事务，但 Result.err 可能提交 | 错误结果回滚 | 快照桥，无行锁 |
| 生豆放行 / 预留 / 领料 / 退料 | 同上 | 回滚修复在；领料多行入口关闭 | RPC 文件未执行 |
| 烘焙完成 | 事务内写批次与熟豆 Lot | 另加损耗原因 | 同上 |
| 成品预留 / 出库 / 退货 | 幂等查在事务外 | 幂等查进事务（PR #3 范围） | RPC 未执行 |
| 杯测提交改质量 | 事务 | 事务 | 仍可能经桥推整表 |
| 盘点 | 成品过账 | 同，无多行版本回滚 | 同 |

## RLS 与前端

- Postgres：`20261115_supabase_auth_rls.sql` 先按 `is_owner`；`20261115_studios_members.sql` 改为工作室角色。`inventory_movements` 与 `finished_lot_movements` 有禁止 UPDATE/DELETE 的触发器。配方明细不对 viewer 开放。`anon` 无业务表权限。`SECURITY DEFINER` 放在 `private`。
- 前端：菜单不按角色过滤到与 RLS 相同的程度。本地无登录。L2/L3 `studioApi` 对只读角色写操作返回 403，配方读走 `studioApiRecipeRead`。这只在配置了 Supabase 且成员行存在时生效。
- 邀请：token 存 SHA-256。接受邀请的安全定义在未执行的 `accept_studio_invite`。L1 的接受路由不能当成 r8.2 已经修好的版本。

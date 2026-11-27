# 统一业务 API 与交易核心（Bot 2）

- 日期：2026-11-24（北京时间）。只读设计，未改代码、未调用 RPC。
- 依据：`src/db/runtime.ts`、`src/db/cloud-bridge.ts`、`src/lib/inventory-rpc-client.ts`、`src/services/*`、66 个 `route.ts`；线上 14 个 `public.r82_*` 函数定义；P0 后端审计与统一现状文档（`/workspace/threebro/p0-ipad-miniprogram/docs/audit/ipad-miniprogram-backend-audit.md`、`audit/ipad-miniprogram-current-state.md`；风险编号沿用 `audit/ipad-miniprogram-risk-register.md` 的 R-xx），已与本轮实查交叉核对。
- 约束：不改库存规则、烘焙曲线、配方计算（SD-06）。下面凡写「补齐」都是让 RPC 与**现有服务函数**语义一致；凡是要改规则的，列入差异报告单独提审。

## 1. 现状：三条数据通路

| 通路 | 触发 | 读 | 写 | 问题 |
|---|---|---|---|---|
| 本地 | 未配 Supabase | 本地 SQLite | SQLite 事务 | 单机，不涉多租户 |
| 云端快照 `studioApi` | 绝大多数路由 | 每请求把工作室 33 主表 + 17 子表全拉进内存 SQLite | 跑完把该工作室**所有行**逐表 upsert，每 200 行一批，**不在一个事务里** | 并发覆盖、部分写入、只 upsert 不删除、无版本号；`/api/studio/sync` 的 `pendingChanges:0, conflicts:[]` 是写死的 |
| 云端 RPC `studioLedgerWrite` | 4 个路由：入库过账、入库冲销、质量放行、配豆过账 | — | 单函数事务 + `FOR UPDATE` 锁余额 + 幂等缓存 | 正确的方向，但会被快照回写覆盖（下一节） |

租户（工作室）id 由服务端 `resolveStudioAccess` 从会话推导，不信前端 ✅；但它取「最早的一条成员记录」（R1）。

## 2. 已知问题清单（纳入设计）

| ID（P0 风险号） | 问题 | 证据 | 处理 |
|---|---|---|---|
| T1 快照覆盖（R-01/R-03） | 两台设备同时写，后写整行覆盖先写；任何快照写请求把拉取时的旧 `inventory_balances` 写回，抹掉 RPC 刚做的扣减 | `cloud-bridge.ts` upsert on id；P0 审计 §5.3 推演（未实际运行） | Phase 2 第一步：快照回写**排除全部余额/流水表**，同时 S3 撤权 |
| T2 部分写入（R-02） | 逐表多次 HTTP，无事务 | `cloud-bridge.ts:324-353, 463-498` | 关键写改 RPC；非关键写改为单表直接写（RLS），不再整库回写 |
| T3 读当写（R-04） | `GET /api/orders`、`GET /api/recipes` 未传 `{write:false}`，每次打开列表都整库回写；viewer 打开订单列表 403 | `src/app/api/orders/route.ts:11-18`、`recipes/route.ts:13` | 改为只读（一行改动，属于共享后端修复，需批准） |
| T4 幂等穿透（R-10） | 同键并发同时穿过 `r82_idempotent_get`；`reserve_finished`、`receive_return_qc`、`resolve_return_qc`、`finish_roast_batch` 无唯一约束兜底，会重复执行；空键不做幂等；键不绑请求内容；无过期 | `20261116_r82_inventory_rpc.sql:49-68` | §4 |
| T5 无幂等的写 | `POST /api/orders` 双击建两单；烘焙事件接口不幂等（UI 文案提示「不要连点」） | `commerce-service.ts:295-371`、`floor-mode.tsx:102,111` | 加幂等键（新接口必须，旧接口随 Phase 2） |
| T6 RPC 语义缺口（R-09） | 见 §5 | 线上函数定义 | 补齐后才能替换快照路径 |
| T7 payload 信任（R-24） | RPC 信任 `ownerId`（S5） | 线上函数定义 | RPC 内部推导 |
| T8 无操作人 | `audit_logs` 无 actor；`owner_id` 不是操作人 | 本轮核对 | 每个 RPC 写 `actor_user_id` |
| T9 熟豆无流水 | `roasted_lots.on_hand_grams` 直接改，无流水表；包材 `on_hand_qty` 同 | 线上列 | 新建 `roasted_lot_movements`、`packaging_material_movements`（**新增表不改规则**；但「包材必须走流水」若改变现有扣减时机，需差异报告） |
| R1（R-08） | 受邀人空工作室 | 成员审计 | P-04/P-05 |

## 3. 目标结构：模块化单体

```
Web（现有页面，不改） ─┐
iPad /tablet         ─┼─> Next.js Route Handlers（按端分组，契约不同、核心相同）
小程序网关 /api/mp/v1  ─┤        │  1. 认证（Supabase 会话 / 小程序会话）
平台控制台（独立部署） ─┘        │  2. 解析 active tenant + 成员复核（不信前端 tenant_id）
                                 │  3. 授权检查（权限点 + entitlements）
                                 ▼
                       业务模块（src/services 按领域拆）
                         ├─ 查询：用户 JWT 直接查 Postgres（RLS 生效），白名单字段
                         └─ 命令：调用 Postgres RPC（单事务）
                                 ▼
                       PostgreSQL：RLS + 复合外键 + DEFINER RPC + 只增流水
```

- 路由分组：现有 `/api/*` 保持路径和响应格式不变（Web 不改）；新增 `/api/tablet/v1/*`、`/api/mp/v1/*`、平台 `/api/platform/v1/*`（独立部署）。
- 统一响应沿用 `src/lib/api.ts` 的 `{ok, value, warnings}` / `{ok:false, error:{code,message,details}}`。
- 领域纯函数（`src/domain/*`：烘焙状态机、库存校验、订单状态、质量门禁、曲线解析）继续是规则的唯一来源；RPC 实现规则时以它们的测试为对照（PGlite 等价测试已有 `src/db/r82-rpc-harness.test.ts`）。

## 4. RPC 标准（每个关键交易都必须满足）

| 要求 | 设计 |
|---|---|
| 签名 | `public.tx_<op>(p_tenant_id uuid, p_idempotency_key text, p_payload jsonb) returns jsonb`，`SECURITY DEFINER`，`search_path=''`，只 grant authenticated（和网关专用角色） |
| 租户校验 | 第一行 `private.require_permission(p_tenant_id, '<perm>')`；租户状态为 grace/suspended 时写操作拒绝 |
| 幂等 | 第一步 `insert into idempotency(tenant_id, op, key, request_hash, status='in_progress') on conflict do nothing returning`；没插进去→读已有行：`completed` 且 hash 相同返回原结果，hash 不同返回 `IDEMPOTENCY_MISMATCH`(409)，`in_progress` 返回 `IN_PROGRESS`(409)；空键拒绝；结束时更新为 `completed` 与结果（同一事务） |
| 并发 | 按固定顺序（lot_id 升序）`SELECT … FOR UPDATE` 锁余额行；判断库存够不够用锁后的值 |
| 原子 | 单据头、行、余额、流水、审计在同一事务；任何异常整体回滚 |
| 操作人 | `actor_user_id := auth.uid()`（网关调用时为 `customer_account_id`），不读 payload |
| 跨租户 | 所有引用 id 在查询时带 `tenant_id = p_tenant_id`；复合外键兜底 |
| 返回 | 单据 id、变更后的余额、流水 id 列表 |

## 5. 关键交易清单

| 交易 | 现有实现 | 现有 RPC 缺口（P-17） | 目标 |
|---|---|---|---|
| 生豆入库过账 / 冲销 | RPC ✅ | — | 加 tenant、actor、新幂等 |
| 生豆质量放行 / 预留 / 释放 | RPC（放行已接线；预留/释放未接线） | — | 同上 |
| 烘焙领料 | 快照 `confirmRoastIssue` | `r82_roast_issue` 只处理单 lot，不更新 `roast_batch_inputs.issued_grams`、不推进批次状态 | 新 `tx_roast_issue`：按投入行批量领料 + 回填 + 状态推进 |
| 烘焙退料 | 快照 | RPC 存在 | 对齐 |
| 烘焙完成（熟豆入库） | 快照 `finishRoastBatch` | `r82_finish_roast_batch` 不检查批次状态（会生成第二个熟豆批次）、不处理质量门禁 | 加状态检查（与现有服务一致，非新规则）+ 写熟豆流水 |
| 取消批次 | 快照 | 无 RPC | 新建 |
| 杯测提交（改熟豆质量） | 快照 | 无 RPC | 新建 |
| 配豆 / 包装 | 配豆 RPC ✅；包装快照 | `r82_post_packaging` 不写 `production_inputs/outputs`、成本、熟豆流水 | 补齐 |
| 订单建立 | 快照，无幂等 | — | 加幂等；单价由服务端定价（Phase 3 价格表上线后） |
| 成品预留 | 快照 | `r82_reserve_finished` 不写预留行、无兜底（重复预留） | 补齐 + 占位幂等 |
| 出库发货 | 快照 | `r82_post_shipment` 不写 `shipment_lines`、不核对订单/预留、不更新 `shipped_bags` 与订单状态 | 补齐 |
| 退货收货 / 质检处理 | 快照 | RPC 不写退货单与成品流水，无兜底 | 补齐 |
| 盘点过账 / 单据冲销 | 快照 | 无 RPC | 新建 |
| 门店称重零售 | **不存在** | — | Phase 3：`tx_retail_post_sale` / `tx_retail_void_sale`（设计见 `/workspace/threebro/p0-ipad-miniprogram/docs/architecture/retail-sales-transaction-design.md`，规则待审） |

## 6. 快照桥接退场步骤（P-16 建议 A）

1. 修 T3（读当写）。
2. `cloud-bridge` 回写排除：`inventory_balances`、`roasted_lots`、`finished_lots`、`packaging_materials`、三张流水表、`finished_lot_reservations`、`studio_rpc_idempotency`；同批上线 S3 撤权。
3. 逐个把 §5 的快照写路由切到 RPC（每切一个，跑并发与部分写入测试）。
4. 非库存写（主数据、配方、曲线、实验）改为「单表直接写 + RLS」，取消整库回写。
5. 读改为直接查询（带 RLS），取消整库拉取。
6. 云端模式下 `withStudioDb` 不再被调用后删除（需审批）；本地 SQLite 模式保留。

## 7. 审计与恢复

- `tenant_audit_logs`：每个命令一条，`actor_user_id/actor_kind/request_id/idempotency_key/before_after 摘要`；只增。
- 恢复：以流水为事实来源，提供只读核对函数 `check_balance_vs_ledger(tenant_id)`（余额 = Σ流水），不一致只报警不自动改；修正通过「调整单」RPC 留痕。
- 备份：见 `DATA-MIGRATION-PLAN.md §2`；Free 套餐无 PITR（P-29）。

## 8. 不变式（测试必须断言）

1. 每个租户每个 (lot, location)：余额 = 初值 + Σ流水。
2. 同一幂等键无论并发多少次，只产生一组单据/流水。
3. 失败的交易不留下任何单据、行、流水、余额变化。
4. 任何写入行的 `tenant_id` 与其引用行一致。
5. 前端传入的价格、owner、actor、tenant 不影响结果（除非是被允许的选择项）。

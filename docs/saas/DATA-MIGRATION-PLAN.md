# 数据迁移计划（Bot 1 + Bot 2）

- 日期：2026-11-24（北京时间）。**这是计划，不是授权**。每一步执行前都需要用户明确批准；本轮没有运行任何迁移、没有 `db push`、没有写库、没有碰 `schema_migrations`。
- 前提决策：P-01=A、P-02=A、P-03=A、P-05=A、P-09=A（均待审）。若裁决不同，本计划相应调整。

## 1. 起点（2026-11-24 实查）

| 项 | 值 |
|---|---|
| 业务表 | 49 张；48 张 0 行，`locations` 1 行（MAIN 默认库位） |
| 身份 | auth.users 1、profiles 1、studios 1、studio_members 1（owner/active）、invites 0 |
| 其他 | audit_logs 0、studio_rpc_idempotency 0、Storage 0 |
| 迁移历史 | `schema_migrations` 17 条 ≠ 仓库 12 个文件（P0 R-31 记 19 条，本轮实查 17 条） |
| 套餐 | Supabase Free，**无 PITR** |

### 1.1 「业务表全是 0 行」降低了多少风险

| 风险 | 有真实数据时 | 现在（5 行身份数据 + 1 行库位） |
|---|---|---|
| 回填 `tenant_id` 出错导致历史断链 | 49 张表逐表回填、逐表核对，需分批避免长锁 | 只需回填 `studios`、`studio_members`、`locations` 3 张表共 3 行；其余 48 张直接加 `NOT NULL` 列 |
| 加 NOT NULL / 复合外键的锁表时间 | 与行数成正比，需要停写窗口 | 空表，毫秒级 |
| 唯一键从 `owner_id` 改到 `tenant_id` 的冲突 | 需先查重 | 无数据，不可能冲突 |
| 跨租户脏数据（S8 已产生的串联行） | 需先扫描修复 | 不存在 |
| 回滚丢数据 | 回滚脚本必须反向迁移数据 | 回滚 = 删除新增对象 + 恢复旧策略，3 行身份数据原样保留 |
| 备份/恢复演练成本 | 大 | 极小（全库逻辑备份很小） |

结论：**数据层面的迁移风险从「49 张表的历史数据回填与一致性」降到「3 行身份数据 + 结构变更」**，剩下的风险几乎全部是**结构与代码兼容**（快照桥接、本地 SQLite、66 个路由、RPC 签名）以及迁移历史不一致。这个窗口是一次性的：**一旦开始录入真实业务数据，这项红利就消失**。建议在 Phase 1 结构迁移完成前，不在线上库录入真实业务数据（或明确接受之后需要回填）。

## 2. 通用规则

1. **每一步都是 expand → migrate → contract**：先加（可空列、新表、新策略并存），再切代码，最后收（NOT NULL、删旧策略、删旧列）。任何一步都可单独回滚。
2. 每个迁移文件配一个 `*_rollback.sql`，在 staging 上先跑「迁移 → 回滚 → 再迁移」。
3. 执行前：逻辑备份（schema + data 导出，保存在 box 与用户指定位置）+ 行数快照 + `pg_policies`/函数定义快照 + 安全顾问输出。参照已有备份格式 `/workspace/threebro/backups/v0.9.0-20261124-160526/`。
4. 不改 `schema_migrations`；先完成 P-09（仓库迁移文件与线上 17 条对齐），再允许任何 `db push`。
5. 先 staging（独立项目，P-29）后生产；生产执行需用户逐步批准。
6. 不删除历史数据；`owner_id` 等旧列只标废弃，contract 阶段删除需单独批准。

## 3. 步骤与顺序

| 步 | 内容 | 依赖 | 回滚 | 数据风险（现状） |
|---|---|---|---|---|
| M0 | 备份 + 基线快照；迁移历史对齐（只改仓库文件） | — | 不涉库 | 无 |
| **H1 热修复** | S1、S2、S4、S6、S7、S13：替换 4 条策略、撤销 anon EXECUTE、改 `accept_studio_invite`；控制台开启泄露密码保护（S12） | M0 | 恢复旧策略定义（已在快照中）；`grant execute` 回去 | 无数据变更 |
| M1 | 新建控制面表：`tenants`、`plans`、`subscriptions`、`entitlements`、`tenant_branding`、`tenant_domains`、`tenant_usage`、`support_grants`、`platform_admins`、`platform_audit_logs` | H1 | `drop table`（新表） | 无 |
| M2 | 回填：为现有 1 个 studio 建 1 个 tenant（状态 active，套餐「内部」）；`studios.tenant_id` 加列→回填→NOT NULL→UNIQUE | M1 | 删列；删 tenant 行 | 1 行 |
| M3 | R1：`handle_new_user` 改为只建 profile（P-05）；新增 `create_tenant` RPC（建 tenant + workspace + owner 成员 + 默认库位）；`accept_invitation` RPC；服务端统一 `getActiveMembership()` + `active_tenant_id` cookie（代码） | M2 | 恢复旧函数定义 | 现有用户不受影响（已有工作室） |
| M4 | 49 张业务表 + `studio_members`、`studio_invites`、`studio_rpc_idempotency` 加 `tenant_id`（可空）→ 回填（只有 `locations` 1 行、成员 1 行需要）→ NOT NULL；`studio_id` 改 NOT NULL；加 `UNIQUE(tenant_id, id)` | M2 | 删列 | 2 行 |
| M5 | 唯一键改为 `(tenant_id, …)`（23 张表），旧 `(owner_id, …)` 唯一键在代码切换后删除；`owner_id` 改可空 | M4 | 恢复旧约束 | 无冲突（空表） |
| M6 | 77 条业务外键替换为复合外键（S8） | M4 | 恢复单列外键 | 空表，无脏数据 |
| M7 | RLS 切换：新建 `is_tenant_member` / `has_permission`；同一事务内替换每张表的 4 条策略；`studios_delete` 移除（S14）；成本/配方头读权限收紧（S11，需 P-12 裁决） | M4、角色表 M8 | 恢复旧策略快照 | 无数据变更；风险在「策略写错导致 Web 读不到」→ staging 全量回归 |
| M8 | `roles`、`permissions`、`role_permissions`、`membership_roles` 新建并预置；现有成员按 `role` 映射；`staff` 加入 | M4 | 删表；成员 `role` 列仍在 | 1 行映射 |
| M9 | `audit_logs` 加 `actor_user_id/actor_kind/support_grant_id/request_id`；`operator_member_id`、`cupper_member_id` 可空列 | M4 | 删列 | 无 |
| M10 | Location 扩展：`locations` 加 `kind/status/地址`；`roasted_lots`、`finished_lots`、`packaging_materials`、`roast_batches`、`roaster_machines`、`shipments`、`stocktakes` 加可空 `location_id`（P-07=B） | M4 | 删列 | 1 行库位补 `kind=warehouse` |
| M11 | Storage：建 `tenant-private`、`tenant-public` 与策略 | M7 | 删 bucket（空） | 无 |
| — Phase 2 — | | | | |
| T1 | 代码：修读当写（R-04）；快照回写排除余额/流水/预留/幂等表 | M7 | 代码回退 | 无 |
| T2 | S3：撤销 authenticated 对余额表的写权限 | T1 **同批** | 恢复 grant/策略 | 无 |
| T3 | 幂等表改造：`tenant_id` 主键、`request_hash`、`status`、`expires_at` | M4 | 恢复旧结构（空表） | 0 行 |
| T4 | 新建 `roasted_lot_movements`、`packaging_material_movements` | M4 | 删表 | 无 |
| T5 | RPC 逐个替换为 `tx_*`（补齐 P-17 缺口、内部推导 actor、撤 anon）；每替换一个，对应路由从快照切到 RPC | T1–T4 | 路由切回旧路径；新函数保留不调用 | 无 |
| T6 | 非库存写改为单表直接写；读改为直接查询；云端停用 `withStudioDb` | T5 | 代码回退 | 无 |

## 4. 历史数据保全（有数据后同样适用）

- 回填一律 `update … set tenant_id = (select tenant_id from studios where id = t.studio_id)`，回填后断言：`count(*) where tenant_id is null = 0`；每表行数迁移前后相等；`studio_id → tenant_id` 映射一一对应。
- 流水表只增，迁移不修改流水内容；余额与流水一致性用只读核对函数校验（迁移前后都跑）。
- 不删任何业务行；旧列保留到 contract 阶段并单独批准。

## 5. 回滚预案

| 情况 | 动作 |
|---|---|
| 某步迁移失败 | 该步在事务内，自动回滚；不进入下一步 |
| 迁移成功但 Web 回归失败 | 执行该步 `*_rollback.sql`；代码回退到上一个 tag |
| 策略切换后有人读不到数据 | 恢复策略快照（单事务），不动数据 |
| 发现数据错误 | 停写 → 从 M0/最近备份恢复到 staging 比对 → 用调整单修正（留痕），不直接改余额 |

Free 套餐无 PITR：回滚只能依赖逻辑备份与回滚脚本，所以**每一步前都要备份**；真实客户数据进入前升级套餐（P-29，涉及费用，用户决定）。

## 6. 本地 SQLite 与快照桥接的兼容

- M4 之后云端多了 `tenant_id`，本地 SQLite 没有：`cloud-bridge` 需要按列白名单写入，并由服务端补 `tenant_id`（过渡期代码）。
- M5 代码切换完成前不要删 `(owner_id, …)` 唯一键：本地模式和快照路径里的查重、幂等（如 `UNIQUE(owner_id, idempotency_key)`）仍依赖它。
- T6 完成后桥接只服务本地模式。

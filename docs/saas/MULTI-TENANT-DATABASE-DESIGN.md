# 多租户数据库设计（Bot 1）

- 日期：2026-11-24（北京时间）。只读设计，**没有任何 SQL 被执行**；文中 SQL 均为示意，不是可直接执行的迁移。
- 依据：线上库 `ehtorkecueqatwympgsy` 系统目录实查 + main `b5e2ad1` 代码。数字见 `../../evidence/BASELINE.md`。
- 决策编号见 `ARCHITECTURE-DECISIONS.md`。本文的推荐方案以 P-01=A、P-02=A、P-03=A、P-06=A、P-07=B 为前提；这些都是**待审**。

## 1. 现状：studios / studio_members 和 SaaS tenant 是什么关系

### 1.1 实际定义

| 对象 | 实际定义（线上） | 对 SaaS 意味着什么 |
|---|---|---|
| `studios` | `id uuid, name, created_by → auth.users (NO ACTION), created_at, updated_at`；RLS：成员可读，owner 可改/删，`created_by = auth.uid()` 即可插入 | 只是「一个账本的容器」。没有状态（试用/停用）、没有套餐、没有 slug/域名、没有品牌、没有删除保护。**任何登录用户都能自建 studio**。 |
| `studio_members` | `id, studio_id → studios (CASCADE), user_id → auth.users (CASCADE), role ∈ {owner,manager,roaster,viewer}, status, last_active_at`；`UNIQUE(studio_id,user_id)`；RLS 见 S1/S6 | 已经是「多对多成员关系」的雏形，结构上可以一人多工作室；但**取当前工作室的逻辑只取第一条**（R1），角色是硬编码 CHECK，没有权限点。 |
| `studio_invites` | `token_hash UNIQUE, email, role ∈ {manager,roaster,viewer}, expires_at, revoked_at, accepted_at, invited_by`；更新策略 `WITH CHECK true`（S2） | 邀请模型可复用，策略必须重写。 |
| `profiles` | `id = auth.users.id (CASCADE), display_name, studio_name`；只能读写自己 | 用户级全局资料，不属于任何租户。`studio_name` 与 `studios.name` 重复且已无人读取。 |
| `private.handle_new_user` | 每个新 auth 用户：建 profile、**新建 studio、成为 owner**、建默认库位 MAIN（`on conflict (owner_id, code) do nothing`） | SaaS 下等于「每个注册账号都是一个租户」。受邀人、未来的消费者账号都会多出空租户（R1）。 |
| 业务表 | 49 张，全部有 `studio_id uuid NULL → studios (NO ACTION)`；32 张有 `owner_id uuid NOT NULL`；**0 条复合外键**；23 张表的业务唯一键以 `owner_id` 打头 | 隔离只在 RLS 一层；关系层没有任何「同租户」约束；唯一性按人不按租户。 |

### 1.2 结论

1. 现有 `studio` ≈ 目标模型里的 **Workspace**，不是完整的 **Tenant**：缺生命周期、订阅、授权、品牌、域名、平台审计，也没有平台方与租户方的权限分离。
2. `studio_members` ≈ `tenant_memberships` 的雏形，可以**复用并改造**，不需要另起员工表。
3. 隔离强度不够：
   - **只有 RLS 一层**，没有复合外键。A 租户的 writer 可以插入一行 `orders.customer_id = B 租户的客户 id`：外键检查不受 RLS 约束，会通过；RLS 只检查 `orders.studio_id` 是 A。结果是 A 的订单挂在 B 的客户上（本文记为 **S8，跨租户关系串联**，本轮新发现，**设计推演，未实际运行**）。
   - `studio_id` 全部可空。RLS 对 NULL `studio_id` 的行谁都看不到，但服务端或未来的平台角色可能写出「无主数据」。
   - 唯一键按 `owner_id`。同一人拥有两个租户时会相互冲突（**S9**，中）。
4. 所以 t294u 说的「不能简单把工作室表改名为租户表」在实际定义上成立。

## 2. 目标模型

```
平台控制层                     身份与权限层                       业务层（全部带 tenant_id）
tenants ──┬─ tenant_domains    profiles (全局, 无 tenant_id)       locations
          ├─ tenant_branding   tenant_memberships ─ membership_roles  suppliers / customers / products / skus
          ├─ subscriptions ─ plans   roles ─ role_permissions ─ permissions  green_bean_profiles / green_bean_lots
          ├─ entitlements      invitations                        inventory_* / roast_* / cupping_* / recipes_*
          ├─ tenant_usage      customer_accounts (小程序, 租户内)   orders / shipments / returns / stocktakes ...
          └─ support_grants    platform_admins (平台方, 独立)      tenant_audit_logs
platform_audit_logs
workspaces = 现有 studios（tenant_id NOT NULL, Phase 1 一对一）
```

### 2.1 平台控制层（全部新建）

| 表 | 关键字段（示意） | 谁能访问 |
|---|---|---|
| `tenants` | `id uuid, slug unique, display_name, status ∈ {trial, active, grace, suspended, pending_deletion, deleted}, created_at, status_changed_at, deleted_at` | 平台角色读写；租户成员只读自己的 `display_name/status` |
| `tenant_domains` | `tenant_id, host unique, kind ∈ {platform_subdomain, custom}, verification_status, verified_at` | 平台写；租户 owner 发起、只读 |
| `tenant_branding` | `tenant_id PK, product_name, logo_path, primary_color, login_bg_path, contact_*, show_powered_by bool` | 租户 owner 写（受授权限制）；公开读最小字段（登录页需要） |
| `plans` | `code, name, version, limits jsonb, features jsonb, is_public` | 平台写，所有人可读公开套餐 |
| `subscriptions` | `tenant_id, plan_code, plan_version, status, current_period_start/end, grace_until, cancel_at` | 平台写；租户 owner 只读 |
| `entitlements` | `tenant_id, key, value jsonb, source ∈ {plan, override, trial}, expires_at` | 平台写；服务端读 |
| `tenant_usage` | `tenant_id, metric, period_date, value, cost_minor` | 服务端写；平台读；租户 owner 读自己的 |
| `support_grants` | `tenant_id, platform_admin_id, scopes text[], access ∈ {read, write}, approved_by (租户 owner), reason, starts_at, expires_at, revoked_at` | 租户 owner 批准/撤销；平台只读自己的授权 |
| `platform_admins` | `user_id, role ∈ {platform_owner, ops, support, billing}, status, mfa_required` | 仅 platform_owner |
| `platform_audit_logs` | `id, actor_admin_id, tenant_id NULL, action, target, support_grant_id, request_id, ip, created_at`（只增） | 平台读；与租户相关的条目在租户审计中镜像一份 |

### 2.2 身份与权限层

| 目标 | 来源 | 动作 |
|---|---|---|
| `profiles` | 现有 `profiles` | **复用**。不加 `tenant_id`（用户全局，一人可属多租户）。`studio_name` 待审删除。 |
| `tenant_memberships` | 现有 `studio_members` | **改造**：加 `tenant_id NOT NULL`；`UNIQUE(tenant_id, user_id)`；`role` 先保留（兼容）并逐步迁到 `membership_roles`；状态加 `invited/active/suspended/removed`；加 `removed_at`、`invited_by`。表名可以保留 `studio_members` 并建同名视图过渡，避免一次改 66 个路由。 |
| `roles` / `permissions` / `role_permissions` / `membership_roles` | 无 | **新建**。Phase 1 只放平台预置的 5 个系统角色（owner/manager/roaster/viewer/staff）与权限点（如 `inventory.write`、`cost.read`、`recipe.read_header`、`recipe.edit`、`members.manage`、`orders.write`、`retail.sell`）。 |
| `invitations` | 现有 `studio_invites` | **改造**：加 `tenant_id`；受邀人不能 UPDATE（只能经 `accept_invitation` RPC）；只升不降。 |
| `customer_accounts` | 无 | **新建**（小程序，Phase 3）：`tenant_id, kind ∈ {consumer,b2b}, customer_id NULL, wx_openid_hash, status`。不进成员表。 |

### 2.3 Workspace 与 Location

- `workspaces` = 现有 `studios`，加 `tenant_id NOT NULL UNIQUE`（Phase 1 一对一，唯一约束保证；以后放开）。
- `locations` = 现有 `locations`（`id text, owner_id, studio_id, code, name, is_default`），**复用并改造**：加 `tenant_id NOT NULL`、`kind ∈ {warehouse, roastery, store}`、`status`、地址字段（可空）；`UNIQUE(tenant_id, code)`；每租户最多一个 `is_default`（部分唯一索引）。

## 3. 逐表映射（54 张表 + 1 视图）

图例：**复用**＝结构基本不变，只加租户列与约束；**改造**＝要改语义、约束或策略；**新建**＝目标实体在现有库中不存在。T＝是否需要 `tenant_id`；L＝是否需要 `location_id`。「行数」为 2026-11-24 实查。

### 3.1 身份 / 工作室类（5 张）

| 现有表 | 行数 | 目标层 / 实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `studios` | 1 | Workspace | 改造 | 是（指向 tenants，唯一） | 否 | 删除改为软删除；DELETE 策略移除（P-26） |
| `studio_members` | 1 | 身份 / tenant_memberships | 改造 | 是 | 否 | 修 S1、S6；R1 由 P-04/P-05 解决 |
| `studio_invites` | 0 | 身份 / invitations | 改造 | 是 | 否 | 修 S2 |
| `profiles` | 1 | 身份 / profiles | 复用 | **否**：用户是全局实体，一人多租户；放 tenant_id 会把用户锁死在一个租户 | 否 | `studio_name` 去留待审 |
| `studio_rpc_idempotency` | 0 | 交易核心 / 幂等 | 改造 | 是（主键 `(tenant_id, op, idempotency_key)`） | 否 | 加 `request_hash, status, expires_at`；S7 撤销 anon SELECT |

### 3.2 主数据（11 张）

| 现有表 | 行数 | 目标实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `locations` | 1 | Location | 改造 | 是 | **本身即地点** | 见 §2.3 |
| `suppliers` | 0 | suppliers | 复用 | 是 | 否：供应商是租户级主数据 | `UNIQUE(tenant_id,name)` |
| `customers` | 0 | customers | 改造 | 是 | 否 | Phase 3 加 `kind/price_list_id/status/contact_phone`（P0 后端审计） |
| `products` | 0 | products | 改造 | 是 | 否：商品目录租户共享 | Phase 3 加公开资料字段 |
| `skus` | 0 | products（规格） | 改造 | 是 | 否 | 价格不放 SKU，走 `price_lists`（新建） |
| `green_bean_profiles` | 0 | green_beans | 复用 | 是 | 否：档案级 | |
| `green_bean_lots` | 0 | green_bean_lots | 复用 | 是 | 否：批次可分布在多个地点，地点在余额行上 | |
| `roaster_machines` | 0 | 设备 | 复用 | 是 | 加可空 L（机器所在烘焙间） | P-07 |
| `packaging_materials` | 0 | 包材（含 `on_hand_qty`） | 改造 | 是 | 加可空 L（P-07=B） | 行上直接存余额且**无流水**，与库存一致性原则不符，列为 Phase 2 差异项，规则改动需审批 |
| `cupping_templates` | 0 | 杯测模板 | 复用 | 是 | 否 | 平台预置模板以后放平台层只读表，不混入租户表 |
| `cupping_template_versions` | 0 | 杯测模板版本 | 复用 | 是 | 否 | |

### 3.3 库存与单据（9 张）

| 现有表 | 行数 | 目标实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `inventory_balances` | 0 | inventory_balances（生豆） | 改造 | 是 | **已有，改 NOT NULL + 复合外键** | S3：撤销 writer 的直接 INSERT/UPDATE/DELETE，只允许 RPC |
| `inventory_movements` | 0 | inventory_ledger（生豆） | 复用 | 是 | 已有 | 只增（触发器禁改删 ✅）；加 `actor_user_id` |
| `inventory_documents` | 0 | 库存单据头（入库/领料/调整） | 复用 | 是 | 否：地点在行上 | `UNIQUE(tenant_id, idempotency_key)` |
| `inventory_document_lines` | 0 | 单据行 | 复用 | 是（新增，现为子表） | 已有 | |
| `roasted_lots` | 0 | 熟豆批次 + 余额 | 改造 | 是 | 可空 L（P-07=B） | S3；**没有熟豆流水表**，新建 `roasted_lot_movements`（Phase 2） |
| `finished_lots` | 0 | 成品批次 + 余额（袋） | 改造 | 是 | 可空 L | S3 |
| `finished_lot_movements` | 0 | 成品流水 | 复用 | 是 | 随 finished_lots | 只增 ✅ |
| `finished_lot_reservations` | 0 | 预留 | 复用 | 是 | 否 | `r82_reserve_finished` 目前不写此表（P-17） |
| `stocktakes` / `stocktake_lines` | 0 / 0 | 盘点 | 复用 | 是 / 是 | 头可空 L / 行已有 | |

### 3.4 烘焙与曲线（7 张）

| 现有表 | 行数 | 目标实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `roast_batches` | 0 | roast_batches | 复用 | 是 | 可空 L | `operator_name` 文本保留，加 `operator_member_id` |
| `roast_batch_inputs` | 0 | 领料行 | 复用 | 是 | 已有 | |
| `roast_batch_events` | 0 | 烘焙事件 | 复用 | 是 | 否：随批次 | 现无幂等（iPad 需要，P0 前端审计） |
| `roast_files` | 0 | roast_logs（原始曲线文件） | 复用 | 是 | 否 | 文件内容存在 `raw_text` 列里，不在 Storage；大文件将来可迁 Storage（§5） |
| `curve_analysis_runs` | 0 | 曲线分析 | 复用 | 是 | 否 | |
| `roast_experiments` / `experiment_variables` / `experiment_results` | 0 | 烘焙实验 | 复用 | 是 | 否 | |
| `suggestion_runs` | 0 | 建议（规则/AI 结果） | 复用 | 是 | 否 | AI 用量计入 `tenant_usage`（P-28） |

### 3.5 杯测（3 张）

| `cupping_sessions` / `cupping_scores` / `cupping_observations` | 0 | cupping_sessions | 复用 | 是 | 否 | `cupper_name` 文本保留，加可空 `cupper_member_id`；提交会改熟豆质量状态，须并入交易核心（Phase 2） |
|---|---|---|---|---|---|---|

### 3.6 配方、包装、生产、成本（8 张）

| 现有表 | 行数 | 目标实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `recipes` | 0 | 配方头 | 改造（策略） | 是 | 否：配方租户共享（t294u 原例） | 读权限收紧（P-12） |
| `recipe_versions` / `recipe_ingredients` | 0 | 配方版本/明细 | 复用 | 是 | 否 | 现已仅 owner/manager/roaster 可读 ✅ |
| `packaging_boms` / `packaging_bom_lines` | 0 | BOM | 复用 | 是 | 否 | |
| `production_runs` / `production_inputs` / `production_outputs` | 0 | 生产（配豆/包装） | 复用 | 是 | 否（地点在库存行） | 成本列读权限收紧 |
| `cost_entries` | 0 | 成本 | 改造（策略） | 是 | 否 | 仅 owner/manager 可读（P-12） |

### 3.7 销售与履约（6 张）

| 现有表 | 行数 | 目标实体 | 动作 | T | L | 说明 |
|---|---|---|---|---|---|---|
| `orders` | 0 | orders | 改造 | 是 | 否（发货地点在 shipments） | 加 `channel`、`customer_account_id`、地址快照（Phase 3）；`POST /api/orders` 加幂等 |
| `order_items` | 0 | order_items | 复用 | 是 | 否 | 单价改为服务端定价（Phase 3） |
| `shipments` / `shipment_lines` | 0 | shipments | 改造 | 是 / 是 | 头加可空 L（发货地点） | 加 `carrier/tracking_no`；`r82_post_shipment` 补写行（P-17） |
| `sales_returns` / `sales_return_lines` | 0 | 退货 | 复用 | 是 / 是 | 否 | 退货 RPC 补写单据与流水（P-17） |

### 3.8 审计（1 张）

| `audit_logs` | 0 | tenant_audit_logs | 改造 | 是 | 否 | 加 `actor_user_id`、`actor_kind ∈ {member, platform_support, system, customer_account}`、`support_grant_id`、`request_id`；目前**没有任何操作人记录**（服务层写 `LOCAL_OWNER_ID`） |
|---|---|---|---|---|---|---|

### 3.9 视图（1 个）

| 视图 | 现状 | 动作 |
|---|---|---|
| `v_inventory_balance_snapshot` | `security_invoker=true` ✅（RLS 生效）；列里**没有 `studio_id`**，只有 `owner_id` | 改造：加 `tenant_id` 列（否则属于多个租户的用户查询时会把两个租户的余额混在一起，调用方无法按租户过滤）。保持 `security_invoker=true`；以后所有新视图必须带此选项，CI 检查。 |

### 3.10 函数与触发器

| 对象 | 类型 | 现状 | 目标 |
|---|---|---|---|
| `private.is_studio_member` / `has_studio_role` | DEFINER，authenticated 可执行（private 无 USAGE，PostgREST 调不到） | 只看 `studio_members` | 改造为 `private.is_tenant_member(tenant_id)` / `private.has_permission(tenant_id, perm)` |
| `private.current_user_email` | DEFINER | 邀请匹配用 | 复用 |
| `private.handle_new_user` | 触发器函数 | 无条件建租户（R1） | 改造：只建 profile（P-05） |
| `private.r82_*`（6 个辅助） | DEFINER，anon/authenticated 有 EXECUTE（但无 schema USAGE） | 锁余额、幂等读写 | 改造：幂等先占位；撤销 anon EXECUTE |
| `public.r82_*`（14 个） | DEFINER，anon 可执行（S4） | 开头拒绝未登录；信任 payload `ownerId`（S5）；部分语义缺失（P-17） | 改造：撤 anon；参数 `p_tenant_id`；内部推导 owner/actor；补齐语义 |
| `public.accept_studio_invite` | DEFINER，anon 可执行 | 已有成员会被覆盖角色（S6）；邀请有邮箱而用户邮箱为空时不校验 | 改造为 `accept_invitation`：只升不降、邮箱必须匹配 |
| `public.is_owner` | invoker | 旧单人模式遗留 | 标记废弃，确认无策略引用后删除（需审批） |
| `public.rls_auto_enable` | event trigger 函数，DEFINER | 自动给 public 新表开 RLS（有益）；authenticated 有 EXECUTE（event trigger 函数不能被直接调用，实际无害） | 保留，撤销 EXECUTE（清理项） |
| `deny_inventory_movement_mutation` / `deny_finished_lot_movement_mutation` + 4 个触发器 | invoker | 流水只增 ✅ | 复用；新流水表照此加 |
| `auth.users.on_auth_user_created` | 触发器 | 调 handle_new_user | 保留触发器，改函数 |

### 3.11 Storage

- 现状：**0 个 bucket、0 个对象、0 条 storage 策略**；代码里没有 Storage 调用。曲线原始文件存在 `roast_files.raw_text`。
- 目标（新建，Phase 1 只建策略框架，Phase 3 用于商品图）：

| bucket | 公开 | 路径约定 | 策略 |
|---|---|---|---|
| `tenant-private` | 否 | `{tenant_id}/{module}/{yyyy}/{object_id}` | 读写：`(storage.foldername(name))[1]::uuid` 属于当前用户的租户且有对应权限点；平台角色无默认权限，仅凭 `support_grants` |
| `tenant-public` | 是（只读） | `{tenant_id}/branding/…`、`{tenant_id}/products/…` | 写：租户 owner/manager；读：公开（只放明确可公开的资料，P0 审计 Q-M14） |
| 导出文件 | 否 | `tenant-private/{tenant_id}/exports/…` | 带过期签名 URL（≤15 分钟），生成即写审计 |

## 4. 隔离的三道约束

### 4.1 每张租户表

```sql
-- 示意，未执行
tenant_id uuid not null references tenants(id),
unique (tenant_id, id)                      -- 给子表做复合外键的目标
-- 业务唯一键从 owner_id 改为 tenant_id
unique (tenant_id, code)
```

### 4.2 复合外键（解决 S8）

所有「业务表 → 业务表」外键都改成 `(tenant_id, x_id) references parent(tenant_id, id)`。线上 public 共 133 条外键：52 条指向 studios、4 条指向 auth.users，其余 **77 条是业务表之间的单列外键**，全部要逐条替换为复合外键。这样 A 租户的订单不可能引用 B 租户的客户——数据库直接拒绝，与 RLS 无关。

### 4.3 RLS

见 `RLS-SECURITY-DESIGN.md`。原则：所有暴露表开 RLS 且 FORCE；策略只用 `tenant_id` 与成员/权限函数；不读 `user_metadata`。

### 4.4 服务端

`tenant_id` 一律由服务端从会话 + `active_tenant_id` cookie + 成员复核得出（现状 `resolveStudioAccess` 已是服务端推导 ✅），前端传入的任何租户 id 只作「选择」，不作「授权」。

## 5. 哪些表**不**加 tenant_id

| 表 | 理由 |
|---|---|
| `profiles` | 用户全局，可属多个租户 |
| `platform_admins`、`platform_audit_logs`（全局部分）、`plans` | 平台层，不属于任何租户；平台审计里的 `tenant_id` 可空，表示「针对某租户的操作」，但不是归属 |
| `permissions`、系统预置 `roles` | 平台统一定义；若高级版允许自定义角色，自定义角色行再带 `tenant_id` |
| Supabase `auth.*`、`storage.*` 系统表 | 由平台管理，用路径与策略隔离 |

## 6. 与现有本地 SQLite 模式的关系

`src/db/sqlite-schema.sql` 55 张表、**没有一处 `studio_id`**，只按 `owner_id` 过滤。本地模式继续作为离线/演示/开发用途，不承担多租户；云端表加的 `tenant_id` 在本地表里不出现，快照桥接按列白名单映射（`cloud-bridge.ts` 现已按表配置列）。这个兼容层随 P-16 逐步退场。

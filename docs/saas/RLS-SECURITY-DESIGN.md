# RLS 与安全设计（Bot 1 + Bot 4）

- 日期：2026-11-24（北京时间）。只读设计，未执行任何策略变更。SQL 均为示意。
- 依据：线上 `pg_policies`、函数定义、`get_advisors(security)`（本轮实查）；代码 main `b5e2ad1`。

## 1. 现状

| 项 | 实查结果 |
|---|---|
| RLS 开启 | 54 张表全部 `relrowsecurity=true`；49 张业务表与 `profiles` 另有 `FORCE`；`studios`、`studio_members`、`studio_invites`、`studio_rpc_idempotency` 未 FORCE（表 owner 角色可绕过，平台角色设计时要注意） |
| 业务表策略 | 每张 4 条：SELECT＝`is_studio_member(studio_id)`；写＝`has_studio_role(studio_id, owner/manager/roaster)`；流水表只有 SELECT+INSERT ✅ |
| 视图 | 唯一视图 `security_invoker=true` ✅ |
| 授权依据 | 只用 `auth.uid()` + `studio_members`，**没有使用 `user_metadata`** ✅（`handle_new_user` 只用 metadata 作工作室名称，不作授权） |
| service_role | 代码禁止服务端持有（`src/lib/supabase/env.ts:23-35`）✅ |
| 浏览器密钥 | 只用 publishable/anon key ✅ |
| Storage | 无 bucket、无策略 |

## 2. 已知漏洞及修复设计

| ID（P0 风险号） | 等级 | 问题（线上定义） | 修复设计 | 归入 |
|---|---|---|---|---|
| **S1**（R-05） | 高 | `studio_members_insert` WITH CHECK 含 `(user_id = auth.uid() AND role = 'owner')`，任何登录用户可把自己插成任意已知 studio 的 owner | 删除该分支。成员只能由 `accept_invitation` RPC 或 `create_tenant` RPC（建租户时插 owner）产生；表上 INSERT 只给 `members.manage` 权限持有者，且不能插 owner | 热修复 H1 |
| **S2**（R-06） | 高 | `studio_invites_update` USING 允许受邀人（邮箱匹配），WITH CHECK `true`：可清空 `revoked_at`、延长 `expires_at`、改 `studio_id` 后再接受 | 受邀人无 UPDATE；UPDATE 只给 `members.manage`，WITH CHECK 与 USING 同条件且禁止改 `tenant_id/token_hash/email`（触发器或列级授权）；接受只经 RPC | 热修复 H1 |
| **S3**（R-07） | 高 | `inventory_balances`、`finished_lots`、`roasted_lots`（以及 `packaging_materials.on_hand_qty`）对 writer 开放 UPDATE/DELETE，可不留流水直接改余额 | 撤销 authenticated 对余额表的 INSERT/UPDATE/DELETE，只留 SELECT；余额只能由 DEFINER RPC 改。**前提**：快照回写先排除这些表，否则 Web 会立即坏 | Phase 2 第一步（与快照排除同批上线） |
| S4（R-23） | 中 | 14 个 `public.r82_*` + `accept_studio_invite` 对 anon 有 EXECUTE（16 条顾问 WARN） | `revoke execute … from anon, public`；新函数默认 `revoke all from public` 后只 grant authenticated | 热修复 H1 |
| S5（R-24） | 中 | RPC 信任 payload 中的 `ownerId`；authenticated 可直接调 RPC 绕过路由层校验 | RPC 内部推导 owner/actor；所有业务前置校验（订单状态、预留）移进 RPC | Phase 2 |
| S6（R-25） | 中 | manager 可改任何成员行（含降级 owner、授予 owner）；`accept_studio_invite` 对已有成员覆盖角色 | 成员变更走 RPC：不能改 owner 行、不能授予 owner；转让 owner 单独 RPC 且需当前 owner；接受邀请只升不降 | 热修复 H1 |
| S7（R-36） | 低 | `studio_rpc_idempotency` 开 RLS 无策略（正确），但 anon 有表级 SELECT | 撤销表级授权 | 热修复 H1 |
| **S8**（SaaS 新增） | 高 | 本轮新发现：**0 条复合外键**，A 的写入可引用 B 的行 id（外键检查不受 RLS 限制） | 复合外键（`MULTI-TENANT-DATABASE-DESIGN.md §4.2`） | Phase 1 |
| S9（SaaS 新增） | 中 | 本轮新发现：23 张表唯一键按 `owner_id`；同一人拥有两个租户会冲突，注册触发器已用 `on conflict do nothing` 静默吞掉第二个默认库位 | 唯一键改 `(tenant_id, …)` | Phase 1 |
| S10（SaaS 新增） | 中 | 本轮核对：`audit_logs` 无操作人列，服务层写 `LOCAL_OWNER_ID`，云端改写成老板 id——**无法追溯谁做了什么** | `actor_user_id` 由 RPC/服务端从 `auth.uid()` 写入 | Phase 1（表结构）+ Phase 2（写入） |
| S11（R-22） | 中 | 成本与配方头 viewer 可读 | 按权限点收紧（P-12，需审批） | Phase 1 |
| S12（R-37） | 低 | 泄露密码保护未开（顾问 WARN） | 控制台开启（属于生产配置变更，需批准） | 热修复 H1 |
| S13（SaaS 新增） | 低 | `accept_studio_invite`：邀请带邮箱而当前用户邮箱为空时跳过邮箱校验 | 邮箱为空即拒绝 | 热修复 H1 |
| S14（SaaS 新增） | 中 | `studios_delete` 允许 owner 硬删工作室，成员/邀请级联删除 | 移除 DELETE 策略，删除走平台生命周期（软删除） | Phase 1 |
| R1（R-08） | 高 | 受邀人落到自己注册时自动建的空工作室 | P-04 + P-05 | Phase 1 第一批 |

## 3. 目标 RLS 模型

### 3.1 辅助函数（DEFINER，`search_path=''`，放 private，只 grant authenticated）

```sql
-- 示意
private.is_tenant_member(p_tenant uuid) returns boolean
  -- exists active membership AND tenants.status in ('trial','active','grace','suspended')
private.has_permission(p_tenant uuid, p_perm text) returns boolean
  -- membership → membership_roles → role_permissions
  -- 'grace' 与 'suspended' 状态下所有 *.write 权限返回 false（只读）
private.support_grant_allows(p_tenant uuid, p_scope text, p_access text) returns boolean
  -- 当前用户是 active platform_admin 且存在未过期、未撤销、覆盖该 scope 的 support_grants
```

### 3.2 业务表策略模板

| 操作 | 条件 |
|---|---|
| SELECT | `private.is_tenant_member(tenant_id)`，敏感表改为 `has_permission(tenant_id, 'cost.read')` 等；OR `support_grant_allows(tenant_id, '<scope>', 'read')` |
| INSERT / UPDATE | `has_permission(tenant_id, '<module>.write')`，WITH CHECK 同条件（防止把行改到别的租户）；余额表、流水表不给 |
| DELETE | 默认不给；需要删除的表（草稿行）单独给权限点 |
| 流水表 | 只有 SELECT；INSERT 只由 DEFINER RPC 完成（比现状更严：现状允许 writer 直接 INSERT 流水） |

`tenant_id` 列不可被 UPDATE（列级 `revoke update (tenant_id)` 或触发器）。

### 3.3 控制面表

| 表 | 租户成员 | 平台角色 |
|---|---|---|
| `tenants` | SELECT 自己租户的基本字段 | 经 `platform_ops` 数据库角色读写 |
| `subscriptions` / `entitlements` / `tenant_usage` | owner 只读 | 读写 |
| `tenant_branding` / `tenant_domains` | owner 写（受授权）；公开端点只读最小字段 | 读写 |
| `support_grants` | owner 增删（批准/撤销） | 只读自己的 |
| `platform_admins` / `platform_audit_logs` | 无 | 读；审计只增 |

## 4. 两套权限体系

| | 租户管理员（owner/manager） | 平台管理员（platform_owner/ops/support/billing） |
|---|---|---|
| 账号来源 | `tenant_memberships` | `platform_admins`（与成员表无关） |
| 登录入口 | 现有 Web / iPad | 独立平台控制台（独立部署，P-13） |
| 数据库身份 | authenticated + RLS | 专用角色 `platform_ops`，只授控制面表；**无业务表权限** |
| 默认可见 | 本租户全部业务数据（按角色） | 租户列表、状态、套餐、用量、域名验证；**看不到配方、成本、供应商、客户名单、订单明细** |
| 紧急支持 | 批准/撤销 `support_grants` | 有有效授权时，经 DEFINER 函数按 scope 访问，默认只读 |
| MFA | 建议 owner 开启 | **强制** |

### 4.1 紧急支持（break-glass）流程

1. 平台 support 发起申请：租户、原因、scope（如 `inventory.read`）、读/写、时长（≤24h，P-14 待审）。
2. 租户 owner 在应用内批准（或安全事件下两名 platform_owner 双人批准并事后通知）。
3. 授权生效期间，平台用户通过专用函数访问，**每一次**读写写入 `platform_audit_logs` 与该租户 `tenant_audit_logs`（`actor_kind='platform_support'`，带 `support_grant_id`）。
4. 到期自动失效（函数检查 `expires_at`，不依赖定时任务）；owner 可随时撤销。
5. 租户 owner 可在设置里看到全部支持访问记录。

## 5. 其他泄漏面（t294u 第七节）

| 面 | 现状 | 设计 |
|---|---|---|
| 图片/文件 | 无 Storage；曲线存 DB | §3.11 of DB 设计：路径首段 tenant_id + 策略 |
| 导出 | `reconciliation/finished`、曲线、批次列表有 CSV 导出（`Content-Disposition`），走现有会话 + 快照，范围是当前工作室 | 导出只经服务端，按 active tenant；生成文件放私有桶 + 短期签名 URL + 审计 |
| 报表/搜索 | 都经 `studioApiRead` 快照，范围为 `resolveStudioAccess` 的工作室 | 改为直接查询时必须带 RLS（用户 JWT），禁止用平台角色查业务表 |
| 日志 | 未发现结构化日志输出业务数据；Vercel 运行日志可能含错误详情 | 日志脱敏：不打印 payload 中的价格、成本、客户信息；日志带 `tenant_id` 便于按租户检索 |
| API | 66 个 route.ts，租户由服务端推导 ✅ | 新 API（`/api/tablet/v1`、`/api/mp/v1`、平台 API）同样只信服务端推导 |
| AI | 平台单 key；label OCR / 解释会把业务数据发给模型服务 | 租户级开关与用量；提示词只含当前租户数据 |
| 幂等缓存 | 主键含 `studio_id` ✅ | 改 `tenant_id`；结果 jsonb 只给同租户 |

## 6. 验收（细节见 QA 文档）

- A/B 对抗矩阵全绿（`QA-AND-SECURITY-TEST-PLAN.md §3`）。
- `get_advisors(security)` 零 ERROR、零 `anon_security_definer_function_executable`。
- CI 静态检查：public 下每张新表 FORCE RLS、每个新视图 `security_invoker`、每个 DEFINER 函数 `search_path=''` 且无 anon EXECUTE。
